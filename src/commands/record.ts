import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { load as yamlLoad } from 'js-yaml';
import { loadScript } from './load-script.js';
import { launchObsidian, renderWithBackground, type CaptureStats } from '../harness.js';
import { SceneRunner, type ActionTiming } from '../runner.js';
import { setupVault, installPlugin, installTheme, registerPlugin } from '../vault.js';
import { createLogger } from '../log.js';
import { applyPluginSettings } from './plugin-settings.js';
import { installCommunityPlugin, installCommunityTheme } from '../vault.js';
import type { Page } from 'playwright';
import type { ScriptSetup, StillnessConfig, VideoScript } from '../types.js';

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

/**
 * Resolve the capture viewport size.
 *
 * Precedence: `--width`/`--height` > `setup.windowSize` > the script's own
 * `width`/`height` > `--resolution` (default `1024x640`). The script's
 * `width`/`height` are real inputs — a script authored at 1280x800 records at
 * 1280x800 without the author passing a flag (plan 058).
 */
function parseResolution(
  opts: CliOpts,
  setup?: ScriptSetup,
  script?: Pick<VideoScript, 'width' | 'height'>,
): { width: number; height: number } {
  const [resW, resH] = (opts.resolution || '1024x640').split('x').map(Number);
  // Validate resolution parts only when they will actually be used
  // (--width/--height take precedence over --resolution).
  if (!opts.width && !setup?.windowSize?.width && !script?.width) {
    requireInt(resW, '--resolution width');
  }
  if (!opts.height && !setup?.windowSize?.height && !script?.height) {
    requireInt(resH, '--resolution height');
  }
  const width = opts.width
    ? Number(opts.width)
    : (setup?.windowSize?.width ?? script?.width ?? resW);
  const height = opts.height
    ? Number(opts.height)
    : (setup?.windowSize?.height ?? script?.height ?? resH);
  if (opts.width && isNaN(width)) {
    console.error('✗ --width must be a number');
    process.exit(1);
  }
  if (opts.height && isNaN(height)) {
    console.error('✗ --height must be a number');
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
  console.error(`✗ Invalid --padding value: "${v}" (use 1, 2, or 4 comma-separated numbers)`);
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
    console.error(`✗ ${flag} ${rule}`);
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

interface StillsCacheState {
  stillsHash: string | null;
  stillsCachePath: string;
}

/**
 * Artifact freshness (plan 088): compares the raw capture's mtime against the
 * final video's. A raw capture NEWER than the final mp4 means the render step
 * never ran (or an older final is sitting next to a fresh capture) — exactly
 * the "final mp4 is older than the raw capture, no warning" defect. Pure so
 * tests can pin the rule without touching the CLI flow.
 */
export function artifactFreshness(rawMtime: number, outMtime: number): 'stale' | 'fresh' {
  // 5 s tolerance: legitimate renders land within milliseconds of the capture
  // they read; only a real skip of the render step leaves raw meaningfully newer.
  const STALE_TOLERANCE_MS = 5_000;
  return rawMtime > outMtime + STALE_TOLERANCE_MS ? 'stale' : 'fresh';
}

/**
 * Stable screenshot ids (R2.2): lowercase kebab-case, filesystem/URL safe,
 * no path separators. Validated fail-fast before any launch (Invariant 6).
 */
const STILL_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Validate script.stills config and every screenshot id (plan 030, Design
 * decision 3): mode ∈ {'only','with-video'}, scale a positive integer, ids
 * kebab-case and unique across the whole script. Any violation is a plain
 * ✗ + exit 1 before any launch — stills ids apply in video mode too.
 */
function validateStills(script: VideoScript): void {
  const stills = script.stills as StillnessConfig | undefined;
  if (stills) {
    if (stills.mode !== undefined && stills.mode !== 'only' && stills.mode !== 'with-video') {
      console.error(`✗ stills.mode must be 'only' or 'with-video' (got "${String(stills.mode)}")`);
      process.exit(1);
    }
    if (stills.scale !== undefined) {
      const n = Number(stills.scale);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
        console.error(
          `✗ stills.scale must be a positive integer (got ${JSON.stringify(stills.scale)})`,
        );
        process.exit(1);
      }
    }
  }
  const seen = new Map<string, string>();
  for (const scene of script.scenes) {
    for (const action of scene.actions) {
      if (action.type !== 'screenshot' || !action.id) continue;
      if (!STILL_ID_RE.test(action.id)) {
        console.error(
          `✗ Invalid screenshot id "${action.id}" in scene "${scene.name}" — use lowercase kebab-case (a-z, 0-9, dashes)`,
        );
        process.exit(1);
      }
      if (seen.has(action.id)) {
        console.error(
          `✗ Duplicate screenshot id "${action.id}" in scenes "${seen.get(action.id)}" and "${scene.name}" — ids must be unique across the script`,
        );
        process.exit(1);
      }
      seen.set(action.id, scene.name);
    }
  }
}

/**
 * Stills cache (R6.2): a third hash file alongside the two video tiers.
 * Keyed on the stills config + everything that affects capture (vault and
 * plugin fingerprints, Obsidian identity, pacing, overlay flags). Video cache
 * files are neither read nor written here, and video runs never touch
 * `.cache-stills-hash` — no cross-poisoning in either direction.
 */
async function computeStillsCache(
  resolvedPath: string,
  outputDir: string,
  opts: CliOpts,
  stillsOnly: boolean,
  stillsScale: number,
): Promise<StillsCacheState> {
  const caching = opts.cache !== false;
  const scriptContent = await fs.promises.readFile(resolvedPath, 'utf8');
  const pluginFingerprint = opts.pluginPath ? await fingerprintPath(opts.pluginPath) : null;
  const vaultFingerprint = opts.vaultConfig
    ? await fingerprintPath(path.resolve(opts.vaultConfig))
    : opts.vault
      ? await fingerprintPath(opts.vault)
      : null;
  const payload = caching
    ? JSON.stringify({
        script: scriptContent,
        stills: { mode: stillsOnly ? 'only' : 'with-video', scale: stillsScale },
        vaultFingerprint,
        pluginFingerprint,
        obsidianPath: opts.obsidianPath || null,
        obsidianCommand: opts.obsidianCommand || null,
        actionDelay: Number(opts.actionDelay ?? 300),
        sceneDelay: Number(opts.sceneDelay ?? 1000),
        showCursor: opts.cursor !== false,
        showOverlay: opts.overlay !== false,
      })
    : null;
  return {
    stillsHash: payload ? crypto.createHash('sha256').update(payload).digest('hex') : null,
    stillsCachePath: path.join(outputDir, '.cache-stills-hash'),
  };
}

/**
 * Stills cache hit: hash matches AND every stable-id still's file exists in
 * outputDir. If any screenshot action lacks an id the cache is skipped
 * (verbose log) — never an error, since numbered names alone can't prove
 * which captures a re-run would refresh.
 */
async function checkStillsCacheHit(
  state: StillsCacheState,
  script: VideoScript,
  outputDir: string,
  log: Log,
): Promise<boolean> {
  if (!state.stillsHash || !fs.existsSync(state.stillsCachePath)) return false;
  const stableIds = script.scenes.flatMap((scene) =>
    scene.actions
      .filter((a) => a.type === 'screenshot' && a.id)
      .map((a) => (a as { id: string }).id),
  );
  if (stableIds.length === 0) {
    log('verbose', 'ℹ Stills cache skipped — no screenshot action declares a stable id');
    return false;
  }
  const cached = await fs.promises.readFile(state.stillsCachePath, 'utf8').catch(() => null);
  if (cached !== state.stillsHash) return false;
  const missing = stableIds.filter((id) => !fs.existsSync(path.join(outputDir, `${id}.png`)));
  if (missing.length > 0) {
    log('verbose', `ℹ Stills cache miss — missing files: ${missing.join(', ')}`);
    return false;
  }
  log('normal', `▸ Stills cached (unchanged) — use --no-cache to force`);
  return true;
}

/** Write the stills cache hash after a successful stills-only run. */
async function writeStillsCache(state: StillsCacheState): Promise<void> {
  if (!state.stillsHash) return;
  await fs.promises.mkdir(path.dirname(state.stillsCachePath), { recursive: true });
  await fs.promises.writeFile(state.stillsCachePath, state.stillsHash, 'utf8');
}

/** Shape of one entry in SceneRunner.captures (plan 031 capture metadata). */
type CaptureMeta = SceneRunner['captures'][number];

/**
 * ODR version for the stills manifest. Walks up to the tool root (same recipe
 * as findToolRoot in load-script.ts) because the command modules execute both
 * bundled (dist/cli.js) and under tsx (src/commands/), so a fixed relative
 * depth to package.json cannot work for both.
 */
export function readOdrVersion(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
          name?: string;
          version?: string;
        };
        if (pkg.name === 'obsidian-demo-recorder' && pkg.version) return pkg.version;
      } catch {
        // Unparseable package.json in an ancestor dir — keep walking rather
        // than fail the run over a best-effort version string.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return 'unknown';
}

/**
 * Stills manifest (R7.1, plan 032): a machine-readable contract for the stills
 * a run produced — `id → file → sha256` plus the capture metadata. Pure
 * post-run output: called only after the scene loop completes successfully;
 * cache-hit short-circuits return long before this, so the existing manifest
 * remains the live record (Design decision 5). A captured file that vanished
 * mid-run fails the run — never a manifest with missing hashes (Invariant 6).
 */
async function writeStillsManifest(
  script: VideoScript,
  resolvedPath: string,
  outputDir: string,
  captures: readonly CaptureMeta[],
  log: Log,
): Promise<void> {
  const scriptContent = await fs.promises.readFile(resolvedPath, 'utf8');
  const stills: Array<Record<string, unknown>> = [];
  for (const capture of captures) {
    let bytes: Buffer;
    try {
      bytes = await fs.promises.readFile(path.join(outputDir, capture.file));
    } catch {
      throw new Error(
        `captured still "${capture.file}" vanished before the manifest was written — re-run the script`,
      );
    }
    stills.push({
      id: capture.id,
      name: capture.name,
      file: capture.file,
      format: capture.format,
      width: capture.width,
      height: capture.height,
      density: capture.density,
      clipSelector: capture.clipSelector,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    });
  }
  const manifest = {
    odrVersion: readOdrVersion(),
    generatedAt: new Date().toISOString(),
    script: {
      id: script.id,
      file: path.basename(resolvedPath),
      hash: crypto.createHash('sha256').update(scriptContent).digest('hex'),
    },
    stills,
  };
  const manifestPath = path.join(outputDir, 'manifest.json');
  await fs.promises.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  log('normal', `▸ Manifest: ${relPath(manifestPath)} (${stills.length} stills)`);
}

/** One measured card span (title/end), as absolute wall-clock ms. */
interface CardSpan {
  kind: 'titleCard' | 'endCard';
  startAt: number;
  endAt: number;
}

/**
 * Timing sidecar (plan 061): the REAL wall-clock span of every scene, action
 * and card, relative to video t=0 (the startRecording() call), plus the
 * script hash so the editor's Review mode can tell "this recording matches the
 * script on disk" from "the script moved on".
 *
 * Written only for video runs, and only after renderOutput() succeeded — a
 * sidecar must never outlive the mp4 it describes (Invariant 6). Preview never
 * calls startRecording() and stills-only runs capture no video, so neither
 * writes one. A cache hit returns long before here: the cached raw.mp4 is
 * byte-identical, so the sidecar the original run wrote stays valid. A
 * recording made before this existed simply has none, and the editor falls
 * back to estimated clip positions with a visible label.
 */
async function writeTimelineSidecar(args: {
  script: VideoScript;
  resolvedPath: string;
  outputDir: string;
  videoFile: string;
  captureStartedAt: number;
  /** The capture's own length, in the same units the video's frame count is:
   *  the wall-clock window the capture actually covered. Measured by the
   *  harness (endedAt − startedAt), NOT derived from the last marker — those
   *  are two different intervals, and comparing them made every run read as
   *  drift. Optional so a sidecar from an older recorder still loads. */
  captureMs?: number;
  frames?: number;
  fps?: number;
  clampLostFrames?: number;
  timings: readonly ActionTiming[];
  cards: readonly CardSpan[];
  log: Log;
}): Promise<void> {
  const { script, resolvedPath, outputDir, videoFile, captureStartedAt, timings, cards, log } =
    args;
  // Two different clocks meet here. Card spans are captured as ABSOLUTE
  // wall-clock ms in run(), so they are rebased onto the capture origin.
  // Runner timings are ALREADY relative to it (the runner stores
  // `Date.now() - captureStartMs`) — rebasing those a second time would
  // subtract the epoch twice and clamp every marker to 0.
  const rebase = (ms: number): number => Math.max(0, Math.round(ms - captureStartedAt));
  const asIs = (ms: number): number => Math.max(0, Math.round(ms));
  const markers: Array<Record<string, unknown>> = cards.map((c) => ({
    kind: c.kind,
    sceneIndex: -1,
    actionIndex: -1,
    startMs: rebase(c.startAt),
    endMs: rebase(c.endAt),
  }));
  for (const t of timings) {
    markers.push({
      kind: t.kind,
      sceneIndex: t.sceneIndex,
      actionIndex: t.actionIndex,
      ...(t.type ? { type: t.type } : {}),
      startMs: asIs(t.startMs),
      endMs: asIs(t.endMs),
    });
  }
  // Ascending by start time so a consumer can walk the markers in one pass.
  markers.sort((a, b) => (a.startMs as number) - (b.startMs as number));
  // Fall back to the last marker only when the harness gave us nothing (an
  // older recorder, or a capture that never started).
  const captureMs =
    args.captureMs ?? markers.reduce((max, m) => Math.max(max, m.endMs as number), 0);
  const scriptContent = await fs.promises.readFile(resolvedPath, 'utf8');
  const timeline = {
    odrVersion: readOdrVersion(),
    generatedAt: new Date().toISOString(),
    script: {
      id: script.id,
      file: path.basename(resolvedPath),
      // Same recipe as the stills manifest's script hash.
      hash: crypto.createHash('sha256').update(scriptContent).digest('hex'),
    },
    video: {
      file: videoFile,
      captureMs,
      // The video's own length is frames × 1/fps, so these are what let a
      // consumer check the capture against the file instead of guessing.
      ...(args.frames === undefined ? {} : { frames: args.frames }),
      ...(args.fps === undefined ? {} : { fps: args.fps }),
      ...(args.clampLostFrames === undefined
        ? {}
        : { clampLostMs: Math.round((args.clampLostFrames / (args.fps || 30)) * 1000) }),
    },
    markers,
  };
  const timelinePath = path.join(outputDir, 'timeline.json');
  await fs.promises.writeFile(timelinePath, `${JSON.stringify(timeline, null, 2)}\n`, 'utf8');
  log('normal', `▸ Timeline: ${relPath(timelinePath)} (${markers.length} markers)`);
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
  setup: ScriptSetup | undefined,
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
    // Layout flags resolve into the pixels of the screencast, so they belong
    // in the recording hash: without them, changing a layout DEFAULT (say the
    // ribbon flipping to visible) would keep serving videos recorded under the
    // old look, because the script file itself never changed.
    layout: {
      hideLeftSidebar: setup?.hideLeftSidebar ?? true,
      hideRightSidebar: setup?.hideRightSidebar ?? true,
      hideRibbon: setup?.hideRibbon ?? false,
      hideStatusBar: setup?.hideStatusBar ?? true,
    },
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
    log('normal', `▸ Using cached video — script and settings unchanged`);
    log('normal', `▸ ${relPath(outputPath)}`);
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

  log('normal', `▸ Recording cached, re-rendering with updated settings...`);
  if (background) {
    await renderWithBackground(state.rawPath, outputPath, fps, width, height, background, encode);
  } else {
    await fs.promises.copyFile(state.rawPath, outputPath);
  }
  await fs.promises.mkdir(path.dirname(state.renderCachePath), { recursive: true });
  await fs.promises.writeFile(state.renderCachePath, state.renderHash, 'utf8');
  log('normal', `✓ Re-render complete: ${relPath(outputPath)}`);
  return true;
}

/**
 * Plan 095: `settings.theme` must name a theme the vault actually has —
 * community names resolve case-insensitively or by kebab slug; the built-in
 * base themes ('obsidian', 'default') always pass. Fails loud at setup
 * instead of silently falling back to the base theme mid-run (Invariant 6).
 */
function validateDefaultTheme(vaultDir: string, scriptSettings: Record<string, unknown>): void {
  const defaultTheme = scriptSettings.theme;
  if (typeof defaultTheme !== 'string' || !defaultTheme) return;
  if (defaultTheme.toLowerCase() === 'obsidian' || defaultTheme.toLowerCase() === 'default') {
    return;
  }
  const themesDir = path.join(vaultDir, '.obsidian', 'themes');
  const installed = fs.existsSync(themesDir) ? fs.readdirSync(themesDir) : [];
  const q = defaultTheme.toLowerCase();
  const ok = installed.some(
    (d) => d.toLowerCase() === q || d.toLowerCase().replace(/[^a-z0-9]+/g, '-') === q,
  );
  if (!ok) {
    throw new Error(
      `settings.theme "${defaultTheme}" is not installed in this vault (installed: ${installed.join(', ') || 'none'}) — add it to setup.themes (community name or { name, sourceDir } folder) or drop settings.theme`,
    );
  }
}

/**
 * Create the vault (copy / config / default), stage themes + plugins, and
 * return its directory plus the CANONICAL ids of plugins that were registered
 * (plan 095). Disabled entries (`enabled: false`) are staged but excluded —
 * verifyPluginsLoaded's expected list is built from these ids.
 */
async function prepareVault(
  opts: CliOpts,
  ctx: {
    setup?: ScriptSetup;
    scriptSettings: Record<string, unknown>;
    scriptCorePlugins: Record<string, boolean>;
    /** Local theme folders (plan 085) — copied pre-launch so Obsidian sees them at startup. */
    localThemes: Array<{ name: string; sourceDir: string }>;
    /** Community themes (plan 085) — installed directly from GitHub
     *  releases; the 1.13 settings window is invisible to Playwright.
     *  plan 100: `version` pins a release tag (omitted = latest). */
    communityThemes: Array<{ name: string; version?: string }>;
    /** Plugins (plan 095/100): community (id-or-name, GitHub release, optional
     *  version pin) or local build. */
    scriptPlugins: Array<{
      idOrName: string;
      sourceDir?: string;
      enabled: boolean;
      version?: string;
    }>;
  },
  tmpVault: string,
): Promise<{ dir: string; installedPluginIds: string[] }> {
  const { setup, scriptSettings, scriptCorePlugins, localThemes, communityThemes, scriptPlugins } =
    ctx;
  // plan 100 (DD3): sourceDir + version on one theme entry is a
  // contradiction — a local build IS its version. Checked once, here, so
  // all three vault paths fail identically, before anything is staged
  // (and before launch).
  for (const t of setup?.themes ?? []) {
    if (typeof t !== 'string' && 'sourceDir' in t && 'version' in t && t.sourceDir && t.version) {
      throw new Error(
        `setup.themes entry "${t.name}": sourceDir and version cannot both be set — a local build IS its version; drop one`,
      );
    }
  }
  // Plan 099: the asset cache lives under ~/.cache/obsidian-demo-recorder
  // (defaultCacheDir inside the module); ODR_CACHE_DIR is the env override
  // (tests/CI). Passing `undefined` lets the module's default resolver run.
  const cacheDir = process.env.ODR_CACHE_DIR || undefined;
  // Stage plugins pre-launch (all three vault paths): community entries fetch
  // from GitHub releases, local { id, sourceDir } entries are validated +
  // copied. Canonical ids come back from the community installer; local
  // entries' canonical id IS the entry id (folder = manifest id, enforced by
  // installPlugin).
  const stagePlugins = async (): Promise<string[]> => {
    const ids: string[] = [];
    for (const p of scriptPlugins) {
      if (p.sourceDir) {
        // plan 100 (DD3): a local build IS its version — the combination is
        // a contradiction, not a precedence rule. Fails loud before launch.
        if (p.version) {
          throw new Error(
            `plugin "${p.idOrName}": sourceDir and version cannot both be set — a local build IS its version; drop one`,
          );
        }
        installPlugin(tmpVault, p.idOrName, p.sourceDir);
        if (p.enabled) {
          registerPlugin(tmpVault, p.idOrName);
          ids.push(p.idOrName);
        }
      } else {
        const canonicalId = await installCommunityPlugin(tmpVault, p.idOrName, {
          enabled: p.enabled,
          timeoutMs: Number(opts.pluginTimeout),
          cacheDir,
          version: p.version,
        });
        if (p.enabled) ids.push(canonicalId);
      }
    }
    return ids;
  };
  if (opts.vault) {
    await fs.promises.cp(opts.vault, tmpVault, { recursive: true });

    // Handle --plugin-path when using --vault
    if (opts.pluginPath) {
      const pluginId = path.basename(opts.pluginPath);
      installPlugin(tmpVault, pluginId, opts.pluginPath);
      registerPlugin(tmpVault, pluginId);
    }
    for (const theme of localThemes) {
      installTheme(tmpVault, theme.name, theme.sourceDir);
    }
    for (const theme of communityThemes) {
      await installCommunityTheme(tmpVault, theme.name, {
        timeoutMs: Number(opts.pluginTimeout),
        cacheDir,
        version: theme.version,
      });
    }
    validateDefaultTheme(tmpVault, scriptSettings);
    return { dir: tmpVault, installedPluginIds: await stagePlugins() };
  }
  if (opts.vaultConfig) {
    for (const theme of communityThemes) {
      await installCommunityTheme(tmpVault, theme.name, {
        timeoutMs: Number(opts.pluginTimeout),
        cacheDir,
        version: theme.version,
      });
    }
    const config = await loadVaultConfig(opts.vaultConfig);
    setupVault(tmpVault, {
      files: [...(config.files || []), ...(setup?.vault?.files || [])],
      plugin: opts.pluginPath
        ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
        : undefined,
      themes: localThemes,
      // Script `setup` wins over the vault config (docs/vault/index.md): the
      // script is the recorded artifact, the config file is environment.
      settings: { ...config.settings, ...scriptSettings },
      corePlugins: { ...config.corePlugins, ...scriptCorePlugins },
    });
    validateDefaultTheme(tmpVault, scriptSettings);
    return { dir: tmpVault, installedPluginIds: await stagePlugins() };
  }
  setupVault(tmpVault, {
    files: [{ path: 'Untitled.md', content: '' }, ...(setup?.vault?.files || [])],
    plugin: opts.pluginPath
      ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
      : undefined,
    themes: localThemes,
    settings: scriptSettings,
    corePlugins: scriptCorePlugins,
  });
  for (const theme of communityThemes) {
    await installCommunityTheme(tmpVault, theme.name, {
      timeoutMs: Number(opts.pluginTimeout),
      cacheDir,
      version: theme.version,
    });
  }
  validateDefaultTheme(tmpVault, scriptSettings);
  return { dir: tmpVault, installedPluginIds: await stagePlugins() };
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

      // Hide ribbon and status bar per ScriptSetup config. The ribbon defaults
      // to VISIBLE (maintainer rule 2026-10-03: the left ribbon is part of the
      // Obsidian look), and Obsidian can leave an inline display:none on it
      // when it starts with the left split collapsed — clear that so the
      // default is deterministic across launches.
      const ribbon = document.querySelector('.workspace-ribbon');
      if (s.hideRibbon) {
        if (ribbon) (ribbon as HTMLElement).style.display = 'none';
      } else if (ribbon && (ribbon as HTMLElement).style.display === 'none') {
        (ribbon as HTMLElement).style.display = '';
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
      hideRibbon: setup?.hideRibbon ?? false,
      hideStatusBar: setup?.hideStatusBar ?? true,
    },
  );
  for (const issue of layoutIssues) {
    log('normal', `! Layout: ${issue}`);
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
    log('normal', `\n▸ Rendering with desktop background...`);
    await renderWithBackground(state.rawPath, outputPath, fps, width, height, background, encode);
    log('normal', `✓ Render complete: ${relPath(outputPath)}`);
  } else {
    await fs.promises.copyFile(state.rawPath, outputPath);
    log('normal', `\n✓ Recording complete: ${relPath(outputPath)}`);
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
  // plan 100 (rev. 2026-10-13): theme objects split LOCAL (with sourceDir)
  // from COMMUNITY (strings, or objects carrying at most { name, version } —
  // a release-tag pin; strings keep plan 085's latest semantics).
  const scriptThemes: Array<{ name: string; version?: string }> = [];
  const localThemes: Array<{ name: string; sourceDir: string }> = [];
  for (const t of setup?.themes ?? []) {
    if (typeof t === 'string') scriptThemes.push({ name: t, version: undefined });
    else if ('sourceDir' in t) localThemes.push(t);
    else scriptThemes.push({ name: t.name, version: t.version });
  }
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
    // plan 095 (rev. 2026-10-09): strings resolve by id OR name in the
    // community index and install from GitHub releases at vault setup; objects
    // are local builds ({ id, sourceDir }) or staged-disabled (enabled: false).
    // plan 100: an object can pin a release TAG via `version` (latest when
    // omitted); sourceDir + version is rejected at prepareVault (DD3).
    scriptPlugins: (setup?.plugins ?? []).map((p) =>
      typeof p === 'string'
        ? { idOrName: p, sourceDir: undefined, enabled: true, version: undefined }
        : {
            idOrName: p.id,
            sourceDir: p.sourceDir,
            enabled: p.enabled !== false,
            version: p.version,
          },
    ),
    scriptPluginSettings: setup?.pluginSettings as Record<string, unknown> | undefined,
    // plan 085 (rev. 2026-10-08): strings install DIRECTLY from GitHub
    // releases during vault setup — Obsidian 1.13 moved Settings into its own
    // window, so the old post-launch UI flow cannot see the browser modal.
    // plan 100: the split is LOCAL (object WITH sourceDir) vs COMMUNITY
    // (strings, plus objects carrying at most { name, version } — a pin).
    scriptThemes,
    localThemes,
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

/** Post-launch extras (plan 095 revamps this): community plugins now install
 *  at vault setup from GitHub releases (prepareVault), so this only applies
 *  `setup.pluginSettings` — AFTER verifyPluginsLoaded, so the plugin objects
 *  exist when settings land. Themes were never here (plan 085: 1.13
 *  settings-window safe setup-time install). */
async function installExtras(
  page: Page,
  ctx: {
    scriptThemes: Array<{ name: string; version?: string }>;
    scriptPluginSettings?: Record<string, unknown>;
  },
  log: Log,
): Promise<void> {
  if (ctx.scriptThemes.length > 0) {
    log(
      'normal',
      `▸ ${ctx.scriptThemes.length} community theme(s) were installed during vault setup (pre-launch; 1.13 settings-window safe)`,
    );
  }
  if (ctx.scriptPluginSettings && Object.keys(ctx.scriptPluginSettings).length > 0) {
    log('normal', '▸ Applying plugin settings...');
    await applyPluginSettings(page, ctx.scriptPluginSettings);
  }
}

/**
 * Plugin verification pass (plan 036): staging a plugin into the vault is not
 * enough on Obsidian 1.13+ — a localStorage gate (`enable-plugin-<appId>`)
 * decides whether `loadPlugin` actually loads, and with the gate unset
 * `loadPlugin` is a silent no-op. For every expected plugin: verify it is in
 * `app.plugins.plugins`; if not, set the gate at runtime and load it, then
 * verify again — failing with the plugin id if it still did not load.
 * Runs post-launch, before the title card, so it behaves identically in video
 * and stills mode and never appears in the recording.
 */
async function verifyPluginsLoaded(page: Page, ids: string[], log: Log): Promise<void> {
  for (const id of ids) {
    const loaded = await page.evaluate((pid) => !!(window as any).app?.plugins?.plugins?.[pid], id);
    if (loaded) continue;
    // Obsidian 1.13+ gate: community-plugins.json alone no longer loads plugins.
    // localStorage lives in the user-data leveldb, so it can only be set here,
    // at runtime. loadPlugin (not enablePluginAndSave, which resolves without
    // loading on the affected builds) is the path proven working in-app.
    await page.evaluate(async (pid) => {
      const app = (window as any).app;
      localStorage.setItem('enable-plugin-' + app.appId, 'true');
      // Await but do NOT return the loadPlugin result: it resolves to the
      // plugin instance, which Playwright cannot serialize.
      await app.plugins.loadPlugin(pid);
    }, id);
    const nowLoaded = await page.evaluate(
      (pid) => !!(window as any).app?.plugins?.plugins?.[pid],
      id,
    );
    if (!nowLoaded) {
      throw new Error(
        `Plugin "${id}" was staged but did not load. ` +
          `Verify the build contains manifest.json + main.js and that Obsidian is 1.13+ compatible ` +
          `(the enable-plugin gate is set at runtime; see docs/troubleshooting.md).`,
      );
    }
    log('normal', `✓ Plugin loaded: ${id}`);
  }
}

/** Print the post-recording summary block. */
function logSummary(script: VideoScript, elapsed: number, log: Log): void {
  const stats = computeStats(script);
  log('normal', '');
  log('normal', '▸ Summary');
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
    console.error(`✗ Script not found: ${resolvedPath}`);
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
    console.error('✗ --vault and --vault-config cannot be combined (pick one)');
    process.exit(1);
  }

  let script;
  try {
    script = loadScript(resolvedPath);
  } catch (err: any) {
    console.error(`✗ Failed to load script: ${err.message}`);
    process.exit(1);
  }

  const {
    setup,
    scriptSettings,
    scriptCorePlugins,
    scriptPlugins,
    scriptPluginSettings,
    scriptThemes,
    localThemes,
  } = mergeScriptContext(script);

  if (opts.fps !== undefined) requireInt(opts.fps, '--fps');
  if (opts.cdpPort !== undefined) requireInt(opts.cdpPort, '--cdp-port');
  if (opts.stillsScale !== undefined) requireInt(opts.stillsScale, '--stills-scale');

  // Stills mode resolution (plan 030, Design decision 1): --stills wins over
  // script stills.mode (precedent: parseResolution — CLI beats script).
  // Plan 047: --preview beats both — the most reduced capture mode wins.
  // Preview runs the real pipeline (launch, actions, cursor/overlays, cards,
  // real pacing) without any capture: no screencast, no stills, no encode.
  const previewMode = opts.preview === true;
  const stillsOnly = !previewMode && (opts.stills === true || script.stills?.mode === 'only');
  validateStills(script);
  const stillsScale = opts.stillsScale ? Number(opts.stillsScale) : (script.stills?.scale ?? 1);

  const { width, height } = parseResolution(opts, setup, script);
  const padding = parsePadding(opts.padding);
  // PERF-04 encode settings (defaults preserve historical output)
  const encode: Encode = {
    crf: opts.crf !== undefined ? requireInt(opts.crf, '--crf', true) : 23,
    preset: opts.preset ?? 'ultrafast',
  };
  const background = buildBackground(opts, padding);

  // Preview never reads or writes cache tiers and never short-circuits on a
  // cache hit — a preview always runs.
  let state: CacheState | null = null;
  if (!previewMode) {
    state = await computeCache(
      resolvedPath,
      scriptName,
      outputDir,
      opts,
      {
        width,
        height,
        padding,
        encode,
      },
      setup,
    );
  }

  let stillsState: StillsCacheState | null = null;
  if (previewMode) {
    log('normal', '▶ Preview: no capture — video, stills, and caches are skipped');
  } else if (stillsOnly) {
    // Stills-only runs use their own cache tier and never read the video
    // cache files (no cross-poisoning, plan 030 Design decision 6).
    stillsState = await computeStillsCache(resolvedPath, outputDir, opts, stillsOnly, stillsScale);
    if (await checkStillsCacheHit(stillsState, script, outputDir, log)) return;
  } else {
    if (await checkFullCacheHit(state!, outputPath, log)) return;
    if (
      await checkPartialCacheHit(
        state!,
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
  }

  let vaultDir: string;

  let page: any;
  let cleanup: (() => Promise<void>) | undefined;
  try {
    if (opts.pluginPath) {
      log('normal', `▸ Loading plugin: ${path.basename(opts.pluginPath)}`);
    }

    const prepared = await prepareVault(
      opts,
      {
        setup,
        scriptSettings,
        scriptCorePlugins,
        localThemes,
        communityThemes: scriptThemes,
        scriptPlugins,
      },
      tmpVault,
    );
    vaultDir = prepared.dir;

    // Screencast starts only via startRecording() below, after setup and the
    // title card — the recording captures the demo, not the setup phase.
    const launchResult = await launchObsidian({
      ...buildLaunchConfig(opts, {
        vaultDir,
        outputDir,
        tmpUserData,
        width,
        height,
        // Same recipe as computeCache's rawPath (plan 047: preview never runs
        // computeCache, but the launch config wants the path — it is never
        // written because startRecording() is never called).
        rawPath: state?.rawPath ?? path.join(outputDir, `${scriptName}.raw.mp4`),
        logLevel,
        encode,
      }),
      onInterrupt: removeTempDirs,
    });
    ({ page, cleanup } = launchResult);

    // Plan 036 + 095: verify every REGISTERED plugin actually loaded
    // (post-launch, pre-title-card). The expected list is exactly the
    // canonical ids prepareVault registered (enabled entries + --plugin-path
    // basename) — disabled entries are excluded by construction.
    const expectedPlugins = [
      ...(opts.pluginPath ? [path.basename(opts.pluginPath)] : []),
      ...prepared.installedPluginIds,
    ];
    if (expectedPlugins.length > 0) {
      await verifyPluginsLoaded(page, expectedPlugins, log);
    }

    // Settings land AFTER verification so the plugin objects exist.
    await installExtras(page, { scriptThemes, scriptPluginSettings }, log);

    await resetLayout(page, setup, log);

    const runner = new SceneRunner(page, {
      outputDir,
      // Stills-only mode suppresses cursor and overlays (R6.1/R6.3): no DOM
      // cursor, ripple, or keyboard annotation is injected, so no still can
      // bake them in. (Note: an explicit `cursor-show`/`overlay-show` in the
      // script cannot surface here either — the DOM is never injected.)
      // Preview keeps cursor and overlays — watching them is the point.
      showOverlays: stillsOnly ? false : opts.overlay !== false,
      showCursor: stillsOnly ? false : opts.cursor !== false,
      screenshots: previewMode ? false : opts.screenshots || false,
      logLevel,
      actionDelay: Number(opts.actionDelay ?? 300),
      sceneDelay: Number(opts.sceneDelay ?? 1000),
      stillsOnly,
      // Plan 031: device scale factor for stills capture (CLI --stills-scale
      // beats script stills.scale; the runner applies the CDP override with a
      // loud 1× fallback per run).
      stillsScale,
      // Plan 091: preview runs honor `breakpoint` actions (pause + resume on
      // terminal Enter); record/stills runs skip them silently.
      preview: previewMode,
    });

    // Inject cursor overlay and keyboard overlay before recording
    await runner.init();

    // Plan 061: video t=0 — the moment the screencast starts. Every measured
    // span is relative to this. Stills-only and preview never call
    // startRecording(), so they leave it null and write no sidecar.
    // Plan 066: the origin is the FIRST FRAME, not the call. The video cannot
    // show anything before it has a frame, so an earlier stamp would charge
    // the video for time it never captured and push every marker late.
    let captureStartedAt: number | null = null;
    // The harness's own view of the capture: first frame, last frame, how many
    // frames reached the encoder, and what the catch-up clamp refused to send.
    let captureStats: CaptureStats | null = null;
    // A harness without stats (older build, or a test double) still records —
    // the sidecar just falls back to the last marker for its length.
    if (!stillsOnly) {
      // If the script has a title card, inject it into the DOM. Video mode
      // waits for the browser to paint it before starting the screencast
      // (the recording captures the demo, not the paint); preview holds the
      // card below without any capture.
      if (script.titleCard) {
        await runner.displayTitleCard(script.titleCard);
        if (!previewMode) {
          await page.waitForTimeout(200);
          // Start the screencast
          captureStats = await launchResult.startRecording();
          captureStartedAt = captureStats?.startedAt ?? Date.now();
        }
      } else if (!previewMode) {
        // Start the screencast
        captureStats = await launchResult.startRecording();
        captureStartedAt = captureStats?.startedAt ?? Date.now();
      }
    }

    if (captureStartedAt !== null) runner.markCaptureStart(captureStartedAt);

    const startTime = Date.now();

    // Card spans are absolute wall-clock; writeTimelineSidecar rebases them.
    const cardSpans: CardSpan[] = [];
    if (!stillsOnly && script.titleCard) {
      // Hold the title card for its configured duration (removal happens here —
      // in video mode the element was painted before the screencast started;
      // in preview there is no capture, the hold is the rehearsal).
      const cardStart = Date.now();
      await runner.waitForTitleCard(script.titleCard);
      cardSpans.push({ kind: 'titleCard', startAt: cardStart, endAt: Date.now() });
    }

    for (let i = 0; i < script.scenes.length; i++) {
      const scene = script.scenes[i];
      log('normal', `\n▶ Scene ${i + 1}/${script.scenes.length}: ${scene.name}`);
      await runner.runScene(scene);
    }

    if (!stillsOnly && script.endCard) {
      const cardStart = Date.now();
      await runner.showEndCard(script.endCard);
      cardSpans.push({ kind: 'endCard', startAt: cardStart, endAt: Date.now() });
    }

    logSummary(script, Date.now() - startTime, log);

    // Finalize the recording before render pass so raw.mp4's moov atom is written
    await cleanup?.();
    cleanup = undefined;
    // Read the final stats AFTER cleanup, and prefer them: endedAt only exists
    // once the tail has been flushed and the pipe closed, so the pair returned
    // by startRecording() is a strictly earlier snapshot.
    const finalStats: CaptureStats | null =
      launchResult.getCaptureStats?.() ?? captureStats ?? null;

    if (previewMode) {
      // Nothing to write: no raw capture to render, no caches to record.
    } else if (stillsOnly && stillsState) {
      await writeStillsCache(stillsState);
    } else if (!stillsOnly) {
      await renderOutput(
        state!,
        background,
        encode,
        Number(opts.fps),
        width,
        height,
        outputPath,
        log,
      );
      await writeCache(state!);
      // Plan 061: the timing sidecar, written only once the mp4 exists — a
      // sidecar describing a video that was never rendered is worse than none.
      // Deliberately NOT part of the cache key: a cache hit re-renders the same
      // raw.mp4 byte-for-byte, so the original run's sidecar stays correct.
      if (captureStartedAt !== null) {
        const startedAt = finalStats?.startedAt ?? null;
        const endedAt = finalStats?.endedAt ?? null;
        const spanMs = startedAt !== null && endedAt !== null ? endedAt - startedAt : undefined;
        await writeTimelineSidecar({
          script,
          resolvedPath,
          outputDir,
          videoFile: path.basename(outputPath),
          captureStartedAt,
          ...(spanMs === undefined ? {} : { captureMs: spanMs }),
          ...(finalStats === null ? {} : { frames: finalStats.frames }),
          fps: Number(opts.fps),
          ...(finalStats === null ? {} : { clampLostFrames: finalStats.clampLostFrames }),
          timings: runner.timings,
          cards: cardSpans,
          log,
        });
      }
    }

    // Stills manifest (plan 032): written for both stills-only and combined
    // (video + screenshot) runs whenever the runner captured anything. A video
    // run with no screenshot actions writes nothing, and cache-hit
    // short-circuits above never reach this line — the existing manifest
    // remains the live record. (Preview never captures: screenshots are
    // forced off, so no manifest.)
    if (runner.captures.length > 0) {
      await writeStillsManifest(script, resolvedPath, outputDir, runner.captures, log);
    }
  } catch (err: any) {
    console.error(`\n✗ Script failed: ${err.message}`);
    // --partial is a video concept (the raw.mp4 salvage path); stills-only
    // mode has no raw capture, so it is ignored there (plan 030 Design
    // decision 4) rather than pointing at a file that will never exist.
    // Preview has no raw capture either (plan 047).
    if (opts.partial && !stillsOnly && !previewMode) {
      console.log(`▸ Partial recording may be available: ${relPath(state!.rawPath)}`);
      console.log(`   (the final .mp4 is produced only after a successful run)`);
    }
    // Plan 088: a run that died between capture and render leaves the PREVIOUS
    // run's final mp4 next to a fresh raw capture — say so instead of letting
    // the stale file masquerade as this run's output.
    if (!stillsOnly && !previewMode && fs.existsSync(state!.rawPath) && fs.existsSync(outputPath)) {
      const rawMtime = fs.statSync(state!.rawPath).mtimeMs;
      const outMtime = fs.statSync(outputPath).mtimeMs;
      if (artifactFreshness(rawMtime, outMtime) === 'stale') {
        console.log(
          `! final video is older than the raw capture — the render step did not run for this attempt`,
        );
        console.log(
          `  raw capture kept at: ${relPath(state!.rawPath)} (re-run to render, or delete the stale final)`,
        );
      }
    }
    process.exitCode = 1;
  } finally {
    await cleanup?.();
    await removeTempDirs();
  }
}
