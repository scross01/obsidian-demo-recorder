import fs from 'fs';
import path from 'path';
import { VaultConfig } from './types.js';

export type { VaultConfig } from './types.js';

/** Obsidian's curated community CSS-theme index (same source the app reads). */
const COMMUNITY_THEMES_URL =
  'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-css-themes.json';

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

  for (const theme of config.themes ?? []) {
    installTheme(dir, theme.name, theme.sourceDir);
  }
}

/**
 * Set up the vault with community themes installed directly from GitHub
 * (async — the settings-window UI flow it replaces cannot run on Obsidian
 * 1.13+; see installCommunityTheme). Local folder entries install sync as
 * before.
 */
export async function setupVaultWithCommunityThemes(
  dir: string,
  config: VaultConfig & { communityThemes?: string[] },
  opts: { communityThemes?: string[]; timeoutMs?: number } = {},
): Promise<void> {
  for (const name of opts.communityThemes ?? []) {
    await installCommunityTheme(dir, name, opts.timeoutMs);
  }
  setupVault(dir, config);
}

/**
 * Copy a local theme folder into `.obsidian/themes/<name>/` (plan 085).
 *
 * Obsidian reads the themes directory at launch, so local themes must be
 * seeded during vault setup — a folder written after startup is invisible to
 * `app.customCss.themes` (measured in the plan-085 probe: `themesKnown: []`).
 * Fails loud when the source is missing or not a theme (Invariant 6): a theme
 * folder without `theme.css` renders nothing and the CSS-theme switch later in
 * the run would poll forever against a name Obsidian never applied.
 */
export function installTheme(vaultDir: string, themeName: string, sourceDir: string): void {
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(
      `theme "${themeName}": source directory not found: ${sourceDir} — setup.themes entries with sourceDir must point at a local theme folder`,
    );
  }
  if (!fs.existsSync(path.join(sourceDir, 'theme.css'))) {
    throw new Error(
      `theme "${themeName}": ${sourceDir} has no theme.css — a theme folder needs theme.css (and usually manifest.json) to load`,
    );
  }
  const themeDir = path.join(vaultDir, '.obsidian', 'themes', themeName);
  fs.mkdirSync(themeDir, { recursive: true });
  fs.cpSync(sourceDir, themeDir, { recursive: true });
}

export interface CommunityThemeEntry {
  name: string;
  repo: string;
}

/** Obsidian's curated community plugin index (same source the app reads). */
const COMMUNITY_PLUGINS_URL =
  'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json';

export interface CommunityPluginEntry {
  id: string;
  name: string;
  repo: string;
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'obsidian-demo-recorder' },
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as unknown;
}

/** kebab-case slug: "Shimmering Focus" → "shimmering-focus". */
function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Pure, unit-testable: resolve user input to a plugin index entry by id OR
 * name, case-insensitive. id wins on collision. Throws with the accepted
 * styles when nothing matches (Invariant 6).
 */
export function resolveCommunityPluginEntry(
  index: CommunityPluginEntry[],
  input: string,
): CommunityPluginEntry {
  const q = input.trim().toLowerCase();
  const entry =
    index.find((p) => p.id.toLowerCase() === q) ?? index.find((p) => p.name.toLowerCase() === q);
  if (!entry) {
    throw new Error(
      `plugin "${input}" not found in Obsidian's community plugin index (${COMMUNITY_PLUGINS_URL}) — check the spelling, or stage a local build with setup.plugins: [{ id, sourceDir }]`,
    );
  }
  return entry;
}

/**
 * Pure: resolve a theme by name (ci), kebab slug of the name, or repo tail —
 * the three styles a user can reasonably type. Name wins on collision.
 */
export function resolveCommunityThemeEntry(
  index: CommunityThemeEntry[],
  input: string,
): CommunityThemeEntry {
  const q = input.trim().toLowerCase();
  const entry =
    index.find((t) => t.name.toLowerCase() === q) ??
    index.find((t) => slugify(t.name) === q) ??
    index.find((t) => t.repo.split('/').pop()?.toLowerCase() === q);
  if (!entry?.repo) {
    throw new Error(
      `theme "${input}" not found in Obsidian's community theme index (${COMMUNITY_THEMES_URL}) — check the spelling or use a local { name, sourceDir } entry`,
    );
  }
  return entry;
}

/**
 * Install a community theme by NAME, directly from its GitHub release —
 * no Obsidian settings window involved.
 *
 * Why not the theme browser: Obsidian 1.13 (July 2026) moved Settings into
 * its own Electron window. The old flow drove the browser modal inside the
 * captured page; the modal now renders in a window Playwright's page handle
 * cannot see, so every lookup failed with "not found in community themes
 * search results" (user report, 2026-10-08). The directory install below
 * uses the same community-css-themes.json index Obsidian's browser reads
 * and the theme repo's own latest release (theme.css + manifest.json), then
 * drops the folder where Obsidian reads themes at launch — exactly what a
 * local { name, sourceDir } entry does. A restart (the runner launches
 * Obsidian AFTER setup) makes it visible to app.customCss.themes.
 */
export async function installCommunityTheme(
  vaultDir: string,
  themeName: string,
  timeoutMs = 30_000,
): Promise<void> {
  const index = (await fetchJson(COMMUNITY_THEMES_URL, timeoutMs)) as CommunityThemeEntry[];
  const entry = resolveCommunityThemeEntry(Array.isArray(index) ? index : [], themeName);

  // Latest release assets (the app's own browser installs from releases too).
  const relRes = await fetch(`https://api.github.com/repos/${entry.repo}/releases/latest`, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'obsidian-demo-recorder' },
  });
  if (!relRes.ok) {
    throw new Error(
      `theme "${themeName}": no GitHub release for ${entry.repo} (HTTP ${relRes.status}) — the theme may publish on a branch instead; use a local { name, sourceDir } entry`,
    );
  }
  const release = (await relRes.json()) as {
    assets?: Array<{ name: string; browser_download_url: string }>;
  };
  const assets = release.assets ?? [];
  const pick = (suffix: string): string | null =>
    assets.find((a) => a.name === suffix || a.name.endsWith(suffix))?.browser_download_url ?? null;
  const cssUrl = pick('theme.css');
  if (!cssUrl) {
    throw new Error(
      `theme "${themeName}": latest release of ${entry.repo} has no theme.css asset — use a local { name, sourceDir } entry`,
    );
  }

  const themeDir = path.join(vaultDir, '.obsidian', 'themes', entry.name);
  fs.mkdirSync(themeDir, { recursive: true });
  for (const [suffix, url] of [
    ['theme.css', cssUrl],
    ['manifest.json', pick('manifest.json')],
  ] as const) {
    if (!url) continue;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'obsidian-demo-recorder' },
    });
    if (!res.ok) {
      throw new Error(`theme "${themeName}": download failed ${url} → HTTP ${res.status}`);
    }
    fs.writeFileSync(path.join(themeDir, suffix), Buffer.from(await res.arrayBuffer()));
  }
}

/**
 * Install a community plugin by ID or NAME, directly from its GitHub release
 * (plan 095) — no Obsidian settings window involved (same 1.13 rationale as
 * installCommunityTheme). Returns the CANONICAL id so callers register and
 * verify under the index's key. `enabled: false` stages files only.
 */
export async function installCommunityPlugin(
  vaultDir: string,
  idOrName: string,
  opts: { enabled?: boolean; timeoutMs?: number } = {},
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const index = (await fetchJson(COMMUNITY_PLUGINS_URL, timeoutMs)) as CommunityPluginEntry[];
  const entry = resolveCommunityPluginEntry(Array.isArray(index) ? index : [], idOrName);

  // Latest release assets (the app's own plugin browser installs from
  // releases too — main.js + manifest.json are required, styles.css optional).
  const relRes = await fetch(`https://api.github.com/repos/${entry.repo}/releases/latest`, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'obsidian-demo-recorder' },
  });
  if (!relRes.ok) {
    throw new Error(
      `plugin "${entry.id}": no GitHub release for ${entry.repo} (HTTP ${relRes.status}) — stage a local build with setup.plugins: [{ id: "${entry.id}", sourceDir }]`,
    );
  }
  const release = (await relRes.json()) as {
    assets?: Array<{ name: string; browser_download_url: string }>;
  };
  const pick = (name: string): string | null =>
    release.assets?.find((a) => a.name === name)?.browser_download_url ?? null;
  const mainUrl = pick('main.js');
  const manifestUrl = pick('manifest.json');
  if (!mainUrl || !manifestUrl) {
    const missing = [!mainUrl && 'main.js', !manifestUrl && 'manifest.json']
      .filter(Boolean)
      .join(' + ');
    throw new Error(
      `plugin "${entry.id}": latest release of ${entry.repo} is missing ${missing} asset(s) — stage a local build with setup.plugins: [{ id, sourceDir }]`,
    );
  }

  const pluginDir = path.join(vaultDir, '.obsidian', 'plugins', entry.id);
  fs.mkdirSync(pluginDir, { recursive: true });
  for (const [name, url] of [
    ['main.js', mainUrl],
    ['manifest.json', manifestUrl],
    ['styles.css', pick('styles.css')],
  ] as const) {
    if (!url) continue;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'obsidian-demo-recorder' },
    });
    if (!res.ok) {
      throw new Error(`plugin "${entry.id}": download failed ${url} → HTTP ${res.status}`);
    }
    fs.writeFileSync(path.join(pluginDir, name), Buffer.from(await res.arrayBuffer()));
  }
  if (opts.enabled !== false) registerPlugin(vaultDir, entry.id);
  return entry.id;
}

export function installPlugin(vaultDir: string, pluginId: string, sourceDir: string): void {
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(
      `plugin "${pluginId}": source directory not found: ${sourceDir} — setup.plugins entries with sourceDir must point at a local plugin build folder`,
    );
  }
  for (const required of ['manifest.json', 'main.js']) {
    if (!fs.existsSync(path.join(sourceDir, required))) {
      throw new Error(
        `plugin "${pluginId}": ${sourceDir} has no ${required} — a plugin folder needs manifest.json + main.js (build the plugin first, then point sourceDir at the output)`,
      );
    }
  }
  // Folder name must equal manifest id when the manifest states one — Obsidian
  // keys plugins by folder name and silently refuses a mismatch.
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, 'manifest.json'), 'utf8')) as {
      id?: unknown;
    };
    if (typeof manifest.id === 'string' && manifest.id !== pluginId) {
      throw new Error(
        `plugin "${pluginId}": ${sourceDir}/manifest.json declares id "${manifest.id}" — rename the entry to { id: "${manifest.id}", sourceDir } so the folder matches the manifest`,
      );
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(
        `plugin "${pluginId}": ${sourceDir}/manifest.json is not valid JSON (${err.message})`,
      );
    }
    throw err;
  }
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
