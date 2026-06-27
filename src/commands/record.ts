import fs from 'fs';
import path from 'path';
import { loadScript } from './load-script.js';
import { launchObsidian } from '../harness.js';
import { SceneRunner } from '../runner.js';
import { setupVault } from '../vault.js';

export async function run(scriptPath: string, opts: Record<string, any>): Promise<void> {
  const resolvedPath = path.resolve(scriptPath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`❌ Script not found: ${resolvedPath}`);
    process.exit(1);
  }

  const [width, height] = (opts.resolution || '1024x640').split('x').map(Number);

  const scriptName = path.basename(resolvedPath, path.extname(resolvedPath));
  const outputDir = opts.outputDir || path.join(process.cwd(), 'output', scriptName);
  const outputPath = path.join(outputDir, `${scriptName}.mp4`);

  const tmpVault = path.join(outputDir, `.tmp-vault-${Date.now()}`);
  const tmpUserData = path.join(outputDir, `.tmp-userdata-${Date.now()}`);

  const script = loadScript(resolvedPath);

  let vaultDir: string;
  if (opts.vault) {
    vaultDir = tmpVault;
    fs.cpSync(opts.vault, tmpVault, { recursive: true });
  } else if (opts.vaultConfig) {
    const config = JSON.parse(fs.readFileSync(path.resolve(opts.vaultConfig), 'utf8'));
    vaultDir = tmpVault;
    setupVault(vaultDir, {
      files: config.files || [],
      plugin: opts.pluginPath
        ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
        : undefined,
      settings: config.settings,
    });
  } else {
    vaultDir = tmpVault;
    setupVault(vaultDir, {
      files: [{ path: 'Untitled.md', content: '' }],
      plugin: opts.pluginPath
        ? { id: path.basename(opts.pluginPath), sourceDir: opts.pluginPath }
        : undefined,
    });
  }

  let browser: any;
  let page: any;
  let cleanup: (() => Promise<void>) | undefined;
  try {
    ({ browser, page, cleanup } = await launchObsidian({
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
    }));

    const runner = new SceneRunner(page, {
      outputDir,
      showOverlays: opts.overlay !== false,
      screenshots: opts.screenshots || false,
    });

    if (script.titleCard) {
      await runner.showTitleCard(script.titleCard);
    }

    for (const scene of script.scenes) {
      console.log(`  ▶ ${scene.name}`);
      await runner.runScene(scene);
    }

    if (script.endCard) {
      await runner.showEndCard(script.endCard);
    }

    console.log(`\n✅ Recording complete: ${outputPath}`);
  } catch (err: any) {
    console.error(`\n❌ Script failed: ${err.message}`);
    if (opts.partial) {
      console.log(`📁 Partial video may be available: ${outputPath}`);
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
