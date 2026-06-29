import fs from 'fs';
import path from 'path';
import { load as yamlLoad } from 'js-yaml';
import { loadScript } from './load-script.js';
import { launchObsidian } from '../harness.js';
import { SceneRunner } from '../runner.js';
import { setupVault, installPlugin, registerPlugin } from '../vault.js';
import { createLogger } from '../log.js';
import { installPlugins, installThemes } from './install-plugin.js';

function loadVaultConfig(configPath: string): any {
  const ext = path.extname(configPath).toLowerCase();
  const raw = fs.readFileSync(path.resolve(configPath), 'utf8');
  if (ext === '.yaml' || ext === '.yml') {
    return yamlLoad(raw);
  }
  return JSON.parse(raw);
}

function relPath(p: string): string {
  const r = path.relative(process.cwd(), p);
  return path.isAbsolute(r) ? r : `./${r}`;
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

export async function run(scriptPath: string, opts: Record<string, any>): Promise<void> {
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

  let script;
  try {
    script = loadScript(resolvedPath);
  } catch (err: any) {
    console.error(`❌ Failed to load script: ${err.message}`);
    process.exit(1);
  }

  // Merge setup block with top-level settings (setup takes precedence)
  const setup = script.setup;
  const scriptSettings = {
    ...(script.settings as Record<string, unknown> | undefined),
    ...(setup?.settings as Record<string, unknown> | undefined),
  };
  const scriptCorePlugins = {
    ...script.corePlugins,
    ...setup?.corePlugins,
  };
  const scriptPlugins = setup?.plugins ?? [];
  const scriptPluginSettings = setup?.pluginSettings as Record<string, unknown> | undefined;
  const scriptThemes = setup?.themes ?? [];
  // Parse resolution: --width/--height override script setup, which overrides --resolution
  const [resW, resH] = (opts.resolution || '1024x640').split('x').map(Number);
  const width = opts.width ? Number(opts.width) : setup?.windowSize?.width ?? resW;
  const height = opts.height ? Number(opts.height) : setup?.windowSize?.height ?? resH;
  if (opts.width && isNaN(width)) { console.error('❌ --width must be a number'); process.exit(1); }
  if (opts.height && isNaN(height)) { console.error('❌ --height must be a number'); process.exit(1); }

  let vaultDir: string;

  let browser: any;
  let page: any;
  let cleanup: (() => Promise<void>) | undefined;
  try {
    if (opts.pluginPath) {
      log('normal', `🔌 Loading plugin: ${path.basename(opts.pluginPath)}`);
    }

    if (opts.vault) {
      vaultDir = tmpVault;
      fs.cpSync(opts.vault, tmpVault, { recursive: true });

      // Handle --plugin-path when using --vault
      if (opts.pluginPath) {
        const pluginId = path.basename(opts.pluginPath);
        installPlugin(tmpVault, pluginId, opts.pluginPath);
        registerPlugin(tmpVault, pluginId);
      }
    } else if (opts.vaultConfig) {
      const config = loadVaultConfig(opts.vaultConfig);
      vaultDir = tmpVault;
      setupVault(vaultDir, {
        files: [
          ...(config.files || []),
          ...(setup?.vault?.files || []),
        ],
        plugin: opts.pluginPath
          ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
          : undefined,
        settings: { ...scriptSettings, ...config.settings },
        corePlugins: { ...scriptCorePlugins, ...config.corePlugins },
      });
    } else {
      vaultDir = tmpVault;
      setupVault(vaultDir, {
        files: [
          { path: 'Untitled.md', content: '' },
          ...(setup?.vault?.files || []),
        ],
        plugin: opts.pluginPath
          ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
          : undefined,
        settings: scriptSettings,
        corePlugins: scriptCorePlugins,
      });
    }

    if (opts.pluginPath) {
      log('normal', `✅ Plugin loaded: ${path.basename(opts.pluginPath)}`);
    }

    // Defer screencast start when there are plugins to install, so the
    // recording only captures the actual demo — not the setup phase.
    const hasPlugins = scriptPlugins.length > 0;
    const hasThemes = scriptThemes.length > 0;
    const hasSetup = hasPlugins || hasThemes;

    const launchResult = await launchObsidian({
      vaultDir,
      userDataDir: opts.vault
        ? path.join(outputDir, '.obsidian-user-data')
        : tmpUserData,
      cdpPort: Number(opts.cdpPort),
      obsidianPath: opts.obsidianPath,
      obsidianCommand: opts.obsidianCommand,
      width,
      height,
      fps: Number(opts.fps),
      outputPath,
      pluginTimeout: Number(opts.pluginTimeout),
      frameDuplication: opts.frameDuplication !== false,
      logLevel,
      deferRecording: true,
    });
    ({ browser, page, cleanup } = launchResult);

    // Install community themes via Obsidian's Appearance settings
    if (scriptThemes.length > 0) {
      log('normal', `🎨 Installing ${scriptThemes.length} theme(s)...`);
      await installThemes(page, scriptThemes, Number(opts.pluginTimeout));
    }

    // Install community plugins via Obsidian's UI
    if (scriptPlugins.length > 0) {
      log('normal', `📦 Installing ${scriptPlugins.length} plugin(s)...`);
      await installPlugins(page, scriptPlugins, scriptPluginSettings, Number(opts.pluginTimeout));
    }

    // Reset layout: close all open pages, configure sidebars per ScriptSetup
    await page.evaluate((s: any) => {
      const app = (window as any).app;
      if (!app?.workspace) return;

      // Close all open leaves (tabs)
      const leaves = app.workspace.getLeavesOfType('markdown');
      for (const leaf of leaves) {
        leaf.detach();
      }

      // Hide left sidebar per ScriptSetup config
      if (s.hideLeftSidebar) {
        const el = document.querySelector('.workspace-split.mod-left-split');
        if (el) (el as HTMLElement).style.display = 'none';
      }

      // Hide right sidebar per ScriptSetup config
      if (s.hideRightSidebar) {
        const el = document.querySelector('.workspace-split.mod-right-split');
        if (el) (el as HTMLElement).style.display = 'none';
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
    }, {
      hideLeftSidebar: setup?.hideLeftSidebar ?? true,
      hideRightSidebar: setup?.hideRightSidebar ?? true,
      hideRibbon: setup?.hideRibbon ?? true,
      hideStatusBar: setup?.hideStatusBar ?? true,
    });
    await page.waitForTimeout(300);

    const runner = new SceneRunner(page, {
      outputDir,
      showOverlays: opts.overlay !== false,
      screenshots: opts.screenshots || false,
      logLevel,
    });

    // Apply script-level theme mode for card styling

    // Inject cursor overlay and keyboard overlay before recording
    await runner.init();

    // If the script has a title card, inject it into the DOM before starting
    // the screencast so the first captured frame already shows the card.
    if (script.titleCard) {
      await runner.displayTitleCard(script.titleCard);
    }

    // Start the screencast
    await launchResult.startRecording();

    const startTime = Date.now();

    // Wait for the title card duration (the element is already in the DOM)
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

    const elapsed = Date.now() - startTime;
    const stats = computeStats(script);

    log('normal', '');
    log('normal', '📊 Summary');
    log('normal', `  • Scenes:      ${stats.sceneCount}`);
    log('normal', `  • Actions:     ${stats.totalActions}`);
    log('normal', `  • Script time: ${formatDuration(stats.totalDurationMs)}`);
    log('normal', `  • Elapsed:     ${formatDuration(elapsed)}`);
    log('normal', `\n✅ Recording complete: ${relPath(outputPath)}`);
  } catch (err: any) {
    console.error(`\n❌ Script failed: ${err.message}`);
    if (opts.partial) {
      console.log(`📁 Partial video may be available: ${relPath(outputPath)}`);
    }
    process.exitCode = 1;
  } finally {
    await cleanup?.();
    if (!opts.vault) {
      fs.rmSync(tmpVault, { recursive: true, force: true });
      fs.rmSync(tmpUserData, { recursive: true, force: true });
    }
  }
}
