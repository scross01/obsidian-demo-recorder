import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { load as yamlLoad } from 'js-yaml';
import { loadScript } from './load-script.js';
import { launchObsidian, renderWithBackground } from '../harness.js';
import { SceneRunner } from '../runner.js';
import { setupVault, installPlugin, registerPlugin } from '../vault.js';
import { createLogger } from '../log.js';
import { installPlugins, installThemes } from './install-plugin.js';
import type { Page } from 'playwright';
import type { ScriptSetup, VideoScript } from '../types.js';

async function loadVaultConfig(configPath: string): Promise<any> {
  const ext = path.extname(configPath).toLowerCase();
  const raw = await fs.promises.readFile(path.resolve(configPath), 'utf8');
  if (ext === '.yaml' || ext === '.yml') {
    return yamlLoad(raw);
  }
  return JSON.parse(raw);
}

function relPath(p: string): string {
  const r = path.relative(process.cwd(), p);
  return path.isAbsolute(r) ? r : `./${r}`;
}

/**
 * Fingerprint a plugin build directory for the recording cache (OBS-1):
 * relative path + size + mtime per file. Rebuilding in place changes the
 * fingerprint → recording hash changes → no stale cache hit. Missing paths
 * fingerprint as "<path>:missing" so deletion also invalidates.
 */
async function fingerprintPath(p: string): Promise<string> {
  if (!fs.existsSync(p)) return `${p}:missing`;
  const st = await fs.promises.stat(p);
  if (st.isFile()) {
    // vault-config is a single file; same size+mtime recipe as walk entries
    return `${p}:file:${st.size}:${st.mtimeMs}`;
  }
  const h = crypto.createHash('sha256');
  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        h.update(`d:${path.relative(p, full)}\n`);
        await walk(full);
      } else {
        const s = await fs.promises.stat(full);
        h.update(`f:${path.relative(p, full)}:${s.size}:${s.mtimeMs}\n`);
      }
    }
  };
  await walk(p);
  return h.digest('hex');
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const r = (s % 60).toFixed(0);
  return `${m}m ${r}s`;
}

function computeStats(script: any) {
  const sceneCount = script.scenes.length;
  let totalActions = 0;
  let totalDurationMs = 0;

  for (const scene of script.scenes) {
    totalActions += scene.actions.length;
    if (scene.duration) totalDurationMs += scene.duration * 1000;
    for (const action of scene.actions) {
      if (action.type === 'wait') totalDurationMs += action.ms;
    }
  }

  if (script.titleCard?.duration) totalDurationMs += script.titleCard.duration * 1000;
  if (script.endCard?.duration) totalDurationMs += script.endCard.duration * 1000;

  return { sceneCount, totalActions, totalDurationMs };
}

// ── ARCH-03: decomposed blocks formerly inlined in run() ─────────────────
// Pure moves — no logic edits, no reordering of side effects.

type Padding = number | { top: number; bottom: number; left: number; right: number };
type CliOpts = Record<string, any>; // the CLI's loose options bag (pre-existing shape)
type Log = (level: 'normal' | 'verbose', ...args: unknown[]) => void;
type Encode = { crf: number; preset: string };

/** --width/--height override script setup, which overrides --resolution. */
function parseResolution(opts: CliOpts, setup?: ScriptSetup): { width: number; height: number } {
  const [resW, resH] = (opts.resolution || '1024x640').split('x').map(Number);
  // Validate resolution parts only when they will actually be used
  // (--width/--height take precedence over --resolution).
  if (!opts.width) requireInt(resW, '--resolution width');
  if (!opts.height) requireInt(resH, '--resolution height');
  const width = opts.width ? Number(opts.width) : (setup?.windowSize?.width ?? resW);
  const height = opts.height ? Number(opts.height) : (setup?.windowSize?.height ?? resH);
  if (opts.width && isNaN(width)) {
    console.error('❌ --width must be a number');
    process.exit(1);
  }
  if (opts.height && isNaN(height)) {
    console.error('❌ --height must be a number');
    process.exit(1);
  }
  return { width, height };
}

/** Parse --padding into a number (uniform) or {top,bottom,left,right} object. */
function parsePadding(v: string | undefined): Padding {
  if (!v) return 40;
  const parts = v.split(',').map((s) => requireInt(s.trim(), '--padding', true));
  if (parts.length === 1) return parts[0];
  if (parts.length === 2)
    return { top: parts[0], bottom: parts[0], left: parts[1], right: parts[1] };
  if (parts.length === 4)
    return { top: parts[0], bottom: parts[2], left: parts[3], right: parts[1] };
  console.error(`❌ Invalid --padding value: "${v}" (use 1, 2, or 4 comma-separated numbers)`);
  process.exit(1);
}

/**
 * Fail fast on non-integer CLI numerics before they reach ffmpeg filters or
 * the CDP port (Invariant 6). `allowZero` is for flags where 0 is meaningful
 * (--crf 0 lossless, --padding 0 flush crop — BackgroundConfig accepts 0).
 */
function requireInt(value: unknown, flag: string, allowZero = false): number {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < (allowZero ? 0 : 1)) {
    const rule = allowZero ? 'must be a non-negative integer' : 'must be a positive integer';
    console.error(`❌ ${flag} ${rule}`);
    process.exit(1);
  }
  return n;
}

/** Build background config from CLI flags. */
function buildBackground(opts: CliOpts, padding: Padding) {
  return opts.background || opts.backgroundColor
    ? {
        imagePath: opts.background || undefined,
        color: opts.backgroundColor || undefined,
        shadow: opts.shadow !== false,
        padding,
      }
    : undefined;
}

interface CacheState {
  recordingHash: string | null;
  renderHash: string | null;
  recCachePath: string;
  renderCachePath: string;
  rawPath: string;
}

/**
 * Two-tier cache: recording hash — things that affect the Obsidian screencast;
 * render hash — recording hash + FFmpeg-only settings (background, shadow,
 * padding). cache semantics covered by plan 007.
 */
async function computeCache(
  resolvedPath: string,
  scriptName: string,
  outputDir: string,
  opts: CliOpts,
  dims: { width: number; height: number; padding: Padding; encode: Encode },
): Promise<CacheState> {
  const { width, height, padding, encode } = dims;
  const caching = opts.cache !== false;
  const scriptContent = await fs.promises.readFile(resolvedPath, 'utf8');
  const pluginFingerprint = opts.pluginPath ? await fingerprintPath(opts.pluginPath) : null;
  const vaultFingerprint = opts.vaultConfig
    ? await fingerprintPath(path.resolve(opts.vaultConfig))
    : opts.vault
      ? await fingerprintPath(opts.vault)
      : null;
  const recOpts = {
    width,
    height,
    fps: Number(opts.fps),
    resolution: opts.resolution,
    frameDuplication: opts.frameDuplication !== false,
    pluginPath: opts.pluginPath || null,
    pluginFingerprint,
    vaultFingerprint,
    actionDelay: Number(opts.actionDelay ?? 300),
    sceneDelay: Number(opts.sceneDelay ?? 1000),
    overlay: opts.overlay !== false,
    showCursor: opts.cursor !== false,
    obsidianPath: opts.obsidianPath || null,
    obsidianCommand: opts.obsidianCommand || null,
    crf: encode.crf,
    preset: encode.preset,
  };
  const recordingPayload = caching
    ? JSON.stringify({ script: scriptContent, opts: recOpts })
    : null;
  const recordingHash = recordingPayload
    ? crypto.createHash('sha256').update(recordingPayload).digest('hex')
    : null;
  const renderPayload = caching
    ? JSON.stringify({
        script: scriptContent,
        opts: {
          ...recOpts,
          shadow: opts.shadow !== false,
          background: opts.background || null,
          backgroundColor: opts.backgroundColor || null,
          padding,
        },
      })
    : null;
  const renderHash = renderPayload
    ? crypto.createHash('sha256').update(renderPayload).digest('hex')
    : null;

  return {
    recordingHash,
    renderHash,
    recCachePath: path.join(outputDir, '.cache-recording-hash'),
    renderCachePath: path.join(outputDir, '.cache-render-hash'),
    rawPath: path.join(outputDir, `${scriptName}.raw.mp4`),
  };
}

/** Full cache hit: both recording AND render settings unchanged. */
async function checkFullCacheHit(
  state: CacheState,
  outputPath: string,
  log: Log,
): Promise<boolean> {
  if (!state.renderHash || !fs.existsSync(state.renderCachePath)) return false;
  const cachedRender = await fs.promises.readFile(state.renderCachePath, 'utf8').catch(() => null);
  if (cachedRender === state.renderHash && fs.existsSync(outputPath)) {
    log('normal', `♻️ Using cached video — script and settings unchanged`);
    log('normal', `📁 ${relPath(outputPath)}`);
    return true;
  }
  return false;
}

/**
 * Partial cache hit: recording unchanged, only render settings changed.
 * Re-render from the cached raw file instead of launching Obsidian again.
 */
async function checkPartialCacheHit(
  state: CacheState,
  fps: number,
  width: number,
  height: number,
  background: ReturnType<typeof buildBackground>,
  encode: Encode,
  outputPath: string,
  log: Log,
): Promise<boolean> {
  if (!state.recordingHash || !state.renderHash || !fs.existsSync(state.recCachePath)) {
    return false;
  }
  const cachedRec = await fs.promises.readFile(state.recCachePath, 'utf8').catch(() => null);
  if (cachedRec !== state.recordingHash || !fs.existsSync(state.rawPath)) return false;

  log('normal', `♻️ Recording cached, re-rendering with updated settings...`);
  if (background) {
    await renderWithBackground(state.rawPath, outputPath, fps, width, height, background, encode);
  } else {
    await fs.promises.copyFile(state.rawPath, outputPath);
  }
  await fs.promises.mkdir(path.dirname(state.renderCachePath), { recursive: true });
  await fs.promises.writeFile(state.renderCachePath, state.renderHash, 'utf8');
  log('normal', `✅ Re-render complete: ${relPath(outputPath)}`);
  return true;
}

/** Create the vault (copy / config / default) and return its directory. */
async function prepareVault(
  opts: CliOpts,
  ctx: {
    setup?: ScriptSetup;
    scriptSettings: Record<string, unknown>;
    scriptCorePlugins: Record<string, boolean>;
  },
  tmpVault: string,
): Promise<string> {
  const { setup, scriptSettings, scriptCorePlugins } = ctx;
  if (opts.vault) {
    await fs.promises.cp(opts.vault, tmpVault, { recursive: true });

    // Handle --plugin-path when using --vault
    if (opts.pluginPath) {
      const pluginId = path.basename(opts.pluginPath);
      installPlugin(tmpVault, pluginId, opts.pluginPath);
      registerPlugin(tmpVault, pluginId);
    }
    return tmpVault;
  }
  if (opts.vaultConfig) {
    const config = await loadVaultConfig(opts.vaultConfig);
    setupVault(tmpVault, {
      files: [...(config.files || []), ...(setup?.vault?.files || [])],
      plugin: opts.pluginPath
        ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
        : undefined,
      // Script `setup` wins over the vault config (docs/vault/index.md): the
      // script is the recorded artifact, the config file is environment.
      settings: { ...config.settings, ...scriptSettings },
      corePlugins: { ...config.corePlugins, ...scriptCorePlugins },
    });
    return tmpVault;
  }
  setupVault(tmpVault, {
    files: [{ path: 'Untitled.md', content: '' }, ...(setup?.vault?.files || [])],
    plugin: opts.pluginPath
      ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
      : undefined,
    settings: scriptSettings,
    corePlugins: scriptCorePlugins,
  });
  return tmpVault;
}

/**
 * Reset layout: close all open pages, configure sidebars per ScriptSetup.
 * Collapse failures are reported, not swallowed (CORR-04).
 */
async function resetLayout(page: Page, setup: ScriptSetup | undefined, log: Log): Promise<void> {
  const layoutIssues: string[] = await page.evaluate(
    (s: any) => {
      const app = (window as any).app;
      if (!app?.workspace) return [];
      const issues: string[] = [];

      // Close all open leaves (tabs)
      const leaves = app.workspace.getLeavesOfType('markdown');
      for (const leaf of leaves) {
        leaf.detach();
      }

      // Collapse sidebars via Obsidian's workspace API (not display:none) so
      // they can be re-expanded later by `focus-sidebar` / palette toggles.
      // Collapse may legitimately fail when the split is absent — report, don't swallow.
      if (s.hideLeftSidebar) {
        try {
          app.workspace.leftSplit.collapse();
        } catch (e) {
          issues.push(`left sidebar collapse failed: ${(e as Error)?.message ?? e}`);
        }
      }

      if (s.hideRightSidebar) {
        try {
          app.workspace.rightSplit.collapse();
        } catch (e) {
          issues.push(`right sidebar collapse failed: ${(e as Error)?.message ?? e}`);
        }
      }

      // Hide ribbon and status bar per ScriptSetup config
      if (s.hideRibbon) {
        const el = document.querySelector('.workspace-ribbon');
        if (el) (el as HTMLElement).style.display = 'none';
      }
      if (s.hideStatusBar) {
        const el = document.querySelector('.status-bar');
        if (el) (el as HTMLElement).style.display = 'none';
      }
      return issues;
    },
    {
      hideLeftSidebar: setup?.hideLeftSidebar ?? true,
      hideRightSidebar: setup?.hideRightSidebar ?? true,
      hideRibbon: setup?.hideRibbon ?? true,
      hideStatusBar: setup?.hideStatusBar ?? true,
    },
  );
  for (const issue of layoutIssues) {
    log('normal', `⚠ Layout: ${issue}`);
  }
  await page.waitForTimeout(300);
}

/** Render pass: apply background/shadow from the raw capture, or copy as-is. */
async function renderOutput(
  state: CacheState,
  background: ReturnType<typeof buildBackground>,
  encode: Encode,
  fps: number,
  width: number,
  height: number,
  outputPath: string,
  log: Log,
): Promise<void> {
  if (background) {
    log('normal', `\n🎨 Rendering with desktop background...`);
    await renderWithBackground(state.rawPath, outputPath, fps, width, height, background, encode);
    log('normal', `✅ Render complete: ${relPath(outputPath)}`);
  } else {
    await fs.promises.copyFile(state.rawPath, outputPath);
    log('normal', `\n✅ Recording complete: ${relPath(outputPath)}`);
  }
}

/** Write cache hashes for future fast re-runs. */
async function writeCache(state: CacheState): Promise<void> {
  if (state.recordingHash) {
    await fs.promises.mkdir(path.dirname(state.recCachePath), { recursive: true });
    await fs.promises.writeFile(state.recCachePath, state.recordingHash, 'utf8');
  }
  if (state.renderHash) {
    await fs.promises.mkdir(path.dirname(state.renderCachePath), { recursive: true });
    await fs.promises.writeFile(state.renderCachePath, state.renderHash, 'utf8');
  }
}

/** Merge setup block with top-level settings (setup takes precedence). */
function mergeScriptContext(script: VideoScript) {
  const setup = script.setup;
  return {
    setup,
    scriptSettings: {
      ...(script.settings as Record<string, unknown> | undefined),
      ...(setup?.settings as Record<string, unknown> | undefined),
    },
    scriptCorePlugins: {
      ...script.corePlugins,
      ...setup?.corePlugins,
    },
    scriptPlugins: (setup?.plugins ?? []) as string[],
    scriptPluginSettings: setup?.pluginSettings as Record<string, unknown> | undefined,
    scriptThemes: (setup?.themes ?? []) as string[],
  };
}

/** Assemble HarnessConfig from CLI opts + resolved run context. */
function buildLaunchConfig(
  opts: CliOpts,
  ctx: {
    vaultDir: string;
    tmpUserData: string;
    width: number;
    height: number;
    rawPath: string;
    outputDir: string;
    logLevel: 'quiet' | 'normal' | 'verbose';
    encode: Encode;
  },
) {
  return {
    vaultDir: ctx.vaultDir,
    userDataDir: opts.vault ? path.join(ctx.outputDir, '.obsidian-user-data') : ctx.tmpUserData,
    cdpPort: Number(opts.cdpPort),
    obsidianPath: opts.obsidianPath,
    obsidianCommand: opts.obsidianCommand,
    width: ctx.width,
    height: ctx.height,
    fps: Number(opts.fps),
    outputPath: ctx.rawPath,
    pluginTimeout: Number(opts.pluginTimeout),
    frameDuplication: opts.frameDuplication !== false,
    logLevel: ctx.logLevel,
    crf: ctx.encode.crf,
    preset: ctx.encode.preset,
  };
}

/** Install community themes + plugins via Obsidian's UI (no-op when empty). */
async function installExtras(
  page: Page,
  ctx: {
    scriptThemes: string[];
    scriptPlugins: string[];
    scriptPluginSettings?: Record<string, unknown>;
  },
  opts: CliOpts,
  log: Log,
): Promise<void> {
  if (ctx.scriptThemes.length > 0) {
    log('normal', `🎨 Installing ${ctx.scriptThemes.length} theme(s)...`);
    await installThemes(page, ctx.scriptThemes, Number(opts.pluginTimeout));
  }
  if (ctx.scriptPlugins.length > 0) {
    log('normal', `📦 Installing ${ctx.scriptPlugins.length} plugin(s)...`);
    await installPlugins(
      page,
      ctx.scriptPlugins,
      ctx.scriptPluginSettings,
      Number(opts.pluginTimeout),
    );
  }
}

/** Print the post-recording summary block. */
function logSummary(script: VideoScript, elapsed: number, log: Log): void {
  const stats = computeStats(script);
  log('normal', '');
  log('normal', '📊 Summary');
  log('normal', `  • Scenes:      ${stats.sceneCount}`);
  log('normal', `  • Actions:     ${stats.totalActions}`);
  log('normal', `  • Script time: ${formatDuration(stats.totalDurationMs)}`);
  log('normal', `  • Elapsed:     ${formatDuration(elapsed)}`);
}

export async function run(scriptPath: string, opts: CliOpts): Promise<void> {
  const logLevel: 'quiet' | 'normal' | 'verbose' = opts.logLevel ?? 'normal';
  const log = createLogger(logLevel);

  const resolvedPath = path.resolve(scriptPath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`❌ Script not found: ${resolvedPath}`);
    process.exit(1);
  }

  const scriptName = path.basename(resolvedPath, path.extname(resolvedPath));
  const outputDir = opts.outputDir || path.join(process.cwd(), 'output', scriptName);
  const outputPath = path.join(outputDir, `${scriptName}.mp4`);

  const tmpVault = path.join(outputDir, `.tmp-vault-${Date.now()}`);
  const tmpUserData = path.join(outputDir, `.tmp-userdata-${Date.now()}`);
  // Shared by the normal finally path and the harness signal handler (plan 016):
  // an interrupted run must not leak temp dirs, and `--vault` runs must not
  // delete the user's persistent `.obsidian-user-data`.
  const removeTempDirs = async (): Promise<void> => {
    // tmpVault is always a disposable copy (either a fresh fixture vault or a
    // temp copy of the user's `--vault`), so remove it on every run. tmpUserData
    // is only disposable for non-`--vault` runs — `--vault` runs use the
    // persistent `.obsidian-user-data` dir under output/, which must survive.
    await fs.promises.rm(tmpVault, { recursive: true, force: true });
    if (!opts.vault) {
      await fs.promises.rm(tmpUserData, { recursive: true, force: true });
    }
  };

  if (opts.vault && opts.vaultConfig) {
    console.error('❌ --vault and --vault-config cannot be combined (pick one)');
    process.exit(1);
  }

  let script;
  try {
    script = loadScript(resolvedPath);
  } catch (err: any) {
    console.error(`❌ Failed to load script: ${err.message}`);
    process.exit(1);
  }

  const {
    setup,
    scriptSettings,
    scriptCorePlugins,
    scriptPlugins,
    scriptPluginSettings,
    scriptThemes,
  } = mergeScriptContext(script);

  if (opts.fps !== undefined) requireInt(opts.fps, '--fps');
  if (opts.cdpPort !== undefined) requireInt(opts.cdpPort, '--cdp-port');
  const { width, height } = parseResolution(opts, setup);
  const padding = parsePadding(opts.padding);
  // PERF-04 encode settings (defaults preserve historical output)
  const encode: Encode = {
    crf: opts.crf !== undefined ? requireInt(opts.crf, '--crf', true) : 23,
    preset: opts.preset ?? 'ultrafast',
  };
  const background = buildBackground(opts, padding);

  const state = await computeCache(resolvedPath, scriptName, outputDir, opts, {
    width,
    height,
    padding,
    encode,
  });

  if (await checkFullCacheHit(state, outputPath, log)) return;
  if (
    await checkPartialCacheHit(
      state,
      Number(opts.fps),
      width,
      height,
      background,
      encode,
      outputPath,
      log,
    )
  ) {
    return;
  }

  let vaultDir: string;

  let page: any;
  let cleanup: (() => Promise<void>) | undefined;
  try {
    if (opts.pluginPath) {
      log('normal', `🔌 Loading plugin: ${path.basename(opts.pluginPath)}`);
    }

    vaultDir = await prepareVault(opts, { setup, scriptSettings, scriptCorePlugins }, tmpVault);

    if (opts.pluginPath) {
      log('normal', `✅ Plugin loaded: ${path.basename(opts.pluginPath)}`);
    }

    // Screencast starts only via startRecording() below, after setup and the
    // title card — the recording captures the demo, not the setup phase.
    const launchResult = await launchObsidian({
      ...buildLaunchConfig(opts, {
        vaultDir,
        outputDir,
        tmpUserData,
        width,
        height,
        rawPath: state.rawPath,
        logLevel,
        encode,
      }),
      onInterrupt: removeTempDirs,
    });
    ({ page, cleanup } = launchResult);

    await installExtras(page, { scriptThemes, scriptPlugins, scriptPluginSettings }, opts, log);

    await resetLayout(page, setup, log);

    const runner = new SceneRunner(page, {
      outputDir,
      showOverlays: opts.overlay !== false,
      showCursor: opts.cursor !== false,
      screenshots: opts.screenshots || false,
      logLevel,
      actionDelay: Number(opts.actionDelay ?? 300),
      sceneDelay: Number(opts.sceneDelay ?? 1000),
    });

    // Inject cursor overlay and keyboard overlay before recording
    await runner.init();

    // If the script has a title card, inject it into the DOM and wait for
    // the browser to paint it before starting the screencast.
    if (script.titleCard) {
      await runner.displayTitleCard(script.titleCard);
      await page.waitForTimeout(200);
    }

    // Start the screencast
    await launchResult.startRecording();

    const startTime = Date.now();

    // Hold the title card for its configured duration (removal happens here —
    // the element was painted before the screencast started).
    if (script.titleCard) {
      await runner.waitForTitleCard(script.titleCard);
    }

    for (let i = 0; i < script.scenes.length; i++) {
      const scene = script.scenes[i];
      log('normal', `\n▶ Scene ${i + 1}/${script.scenes.length}: ${scene.name}`);
      await runner.runScene(scene);
    }

    if (script.endCard) {
      await runner.showEndCard(script.endCard);
    }

    logSummary(script, Date.now() - startTime, log);

    // Finalize the recording before render pass so raw.mp4's moov atom is written
    await cleanup?.();
    cleanup = undefined;

    await renderOutput(state, background, encode, Number(opts.fps), width, height, outputPath, log);
    await writeCache(state);
  } catch (err: any) {
    console.error(`\n❌ Script failed: ${err.message}`);
    if (opts.partial) {
      console.log(`📁 Partial recording may be available: ${relPath(state.rawPath)}`);
      console.log(`   (the final .mp4 is produced only after a successful run)`);
    }
    process.exitCode = 1;
  } finally {
    await cleanup?.();
    await removeTempDirs();
  }
}
