import fs from 'fs';
import path from 'path';
import { VaultConfig } from './types.js';

export type { VaultConfig } from './types.js';

const DEFAULT_APP_CONFIG = {
  alwaysUpdateLinks: true,
  readableLineLength: true,
  promptDelete: false,
  communityPluginsEnabled: true,
};

const DEFAULT_APPEARANCE_CONFIG = {
  theme: 'obsidian',
  baseFontSize: 16,
};

function mergeSettings(
  base: Record<string, unknown>,
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  if (!overrides) return { ...base };
  return { ...base, ...overrides };
}

const DEFAULT_CORE_PLUGINS: Record<string, boolean> = {
  sync: false,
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

  const appSettings = config.settings
    ? mergeSettings(DEFAULT_APP_CONFIG, config.settings)
    : DEFAULT_APP_CONFIG;
  fs.writeFileSync(path.join(obsidianDir, 'app.json'), JSON.stringify(appSettings, null, 2));

  const appearanceKeys = [
    'baseFontSize',
    'accentColor',
    'monospaceFontFamily',
    'interfaceFontFamily',
    'translucency',
  ] as const;
  const appearanceSettings: Record<string, unknown> = { ...DEFAULT_APPEARANCE_CONFIG };
  if (config.settings) {
    for (const key of appearanceKeys) {
      if (config.settings[key] !== undefined) {
        appearanceSettings[key] = config.settings[key];
      }
    }
    // themeMode ('light'|'dark') → appearance.json 'theme' ('default'|'obsidian')
    if ((config.settings as any).themeMode !== undefined) {
      appearanceSettings.theme =
        (config.settings as any).themeMode === 'light' ? 'default' : 'obsidian';
    }
    // settings.theme (CSS theme name) → appearance.json 'cssTheme'
    if ((config.settings as any).theme !== undefined) {
      appearanceSettings.cssTheme = (config.settings as any).theme;
    }
  }
  fs.writeFileSync(
    path.join(obsidianDir, 'appearance.json'),
    JSON.stringify(appearanceSettings, null, 2),
  );

  const corePlugins = config.corePlugins
    ? { ...DEFAULT_CORE_PLUGINS, ...config.corePlugins }
    : DEFAULT_CORE_PLUGINS;
  fs.writeFileSync(
    path.join(obsidianDir, 'core-plugins.json'),
    JSON.stringify(corePlugins, null, 2),
  );

  // Pre-enable community plugins (restricted mode OFF) so Obsidian
  // doesn't show a trust dialog that blocks automated plugin installation.
  const communityPluginsPath = path.join(obsidianDir, 'community-plugins.json');
  if (!fs.existsSync(communityPluginsPath)) {
    fs.writeFileSync(communityPluginsPath, '[]');
  }

  if (config.plugin) {
    installPlugin(dir, config.plugin.id, config.plugin.sourceDir);
    registerPlugin(dir, config.plugin.id);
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

/** Register a plugin in community-plugins.json so Obsidian auto-enables it. */
export function registerPlugin(vaultDir: string, pluginId: string): void {
  const communityPluginsPath = path.join(vaultDir, '.obsidian', 'community-plugins.json');
  let communityPlugins: string[] = [];
  if (fs.existsSync(communityPluginsPath)) {
    communityPlugins = JSON.parse(fs.readFileSync(communityPluginsPath, 'utf8'));
  }
  if (!communityPlugins.includes(pluginId)) {
    communityPlugins.push(pluginId);
    fs.writeFileSync(communityPluginsPath, JSON.stringify(communityPlugins, null, 2));
  }
}
