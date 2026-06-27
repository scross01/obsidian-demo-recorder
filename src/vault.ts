import fs from 'fs';
import path from 'path';

export interface VaultConfig {
  files: Array<{ path: string; content: string }>;
  plugin?: {
    id: string;
    sourceDir: string;
  };
  settings?: Record<string, unknown>;
}

const DEFAULT_APP_CONFIG = {
  alwaysUpdateLinks: true,
  readableLineLength: true,
  promptDelete: false,
};

export function setupVault(dir: string, config: VaultConfig): void {
  fs.mkdirSync(dir, { recursive: true });

  for (const file of config.files) {
    const filePath = path.join(dir, file.path);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, file.content);
  }

  const obsidianDir = path.join(dir, '.obsidian');
  fs.mkdirSync(obsidianDir, { recursive: true });

  fs.writeFileSync(
    path.join(obsidianDir, 'app.json'),
    JSON.stringify(config.settings ?? DEFAULT_APP_CONFIG),
  );

  if (config.plugin) {
    installPlugin(dir, config.plugin.id, config.plugin.sourceDir);
  }
}

export function installPlugin(vaultDir: string, pluginId: string, sourceDir: string): void {
  const pluginDir = path.join(vaultDir, '.obsidian', 'plugins', pluginId);
  fs.mkdirSync(pluginDir, { recursive: true });

  for (const file of fs.readdirSync(sourceDir)) {
    if (file.endsWith('.js') || file.endsWith('.json') || file.endsWith('.css')) {
      fs.copyFileSync(path.join(sourceDir, file), path.join(pluginDir, file));
    }
  }
}
