import fs from 'fs';
import os from 'os';
import path from 'path';
// registerPlugin stays a vault-file concern (vault.ts) and is only used at
// CALL time inside installCommunityPlugin — the vault.ts ⇄ community-assets.ts
// import cycle is init-safe because both sides touch only hoisted function
// declarations, never module-init state.
import { registerPlugin } from './vault.js';

/**
 * Community plugin/theme assets: index resolution, GitHub release fetch,
 * and (plan 099) the on-disk asset cache under ~/.cache/obsidian-demo-recorder.
 *
 * Extracted from vault.ts so network/cache concerns live apart from
 * vault-file concerns; vault.ts re-exports every public symbol, so all
 * existing import paths keep working. `registerPlugin`/`installPlugin`
 * remain in vault.ts.
 *
 * Cache semantics (plan 099 design decisions):
 * - Index JSON is disk-cached with a 1-hour TTL; release JSON is ALWAYS
 *   fetched fresh (it is the sole source of truth for "latest"); the
 *   expensive asset bytes are cached forever per release tag.
 * - Cache READ/WRITE failures during a recording are best-effort (one
 *   warning line, then fall through to the network). `odr cache` fails
 *   loud — managing the cache is its whole job.
 * - `.odr-cache-meta.json` is written LAST; its absence marks the
 *   directory incomplete (treated as a miss, never a corruption).
 */

/** Obsidian's curated community CSS-theme index (same source the app reads). */
export const COMMUNITY_THEMES_URL =
  'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-css-themes.json';

/** Obsidian's curated community plugin index (same source the app reads). */
export const COMMUNITY_PLUGINS_URL =
  'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json';

export interface CommunityThemeEntry {
  name: string;
  repo: string;
}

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

// ── On-disk asset cache (plan 099) ──────────────────────────────────────────

export type AssetCacheKind = 'plugins' | 'themes';

/** `resolution: 'tag'` exists for plan 100's version pinning. */
export interface CacheMeta {
  kind: AssetCacheKind;
  key: string;
  repo: string;
  tag: string;
  resolution: 'latest' | 'tag';
  fetchedAt: number;
  assets: Array<{ name: string; bytes: number }>;
}

export interface CacheEntryInfo extends CacheMeta {
  dir: string;
}

export interface CacheOpts {
  cacheDir?: string;
  timeoutMs?: number;
}

const META_FILE = '.odr-cache-meta.json';
/** Community indexes change membership rarely; one hour is plenty (see
 *  plan 099 maintenance notes — the editor's in-memory TTL is 10 min). */
const INDEX_TTL_MS = 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 30_000;

/** `~/.cache/obsidian-demo-recorder` unless ODR_CACHE_DIR overrides. */
export function defaultCacheDir(): string {
  return process.env.ODR_CACHE_DIR || path.join(os.homedir(), '.cache', 'obsidian-demo-recorder');
}

function resolveCacheDir(cacheDir?: string): string {
  return cacheDir ?? defaultCacheDir();
}

function cacheTagDir(cacheDir: string, kind: AssetCacheKind, key: string, tag: string): string {
  return path.join(cacheDir, kind, key, tag);
}

function warnCache(scope: string, err: unknown): void {
  // One line, then fall through to the network: a broken cache must never
  // break a recording (plan 099 design decision 4). A write failure is an
  // environment problem worth surfacing, not silent.
  const msg = err instanceof Error ? err.message : String(err);
  console.log(`⚠ asset cache: ${scope}: ${msg}`);
}

/**
 * Read the community index through a 1-hour disk cache (write-through on
 * fetch). A missing, stale, or corrupt cache is a MISS — the network
 * fetch's errors still propagate (the cache never masks an unreachable
 * index).
 */
export async function readIndex<T = CommunityPluginEntry>(
  kind: AssetCacheKind,
  cacheDir: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ entries: T[]; source: 'cache' | 'network' }> {
  const indexFile = path.join(cacheDir, 'indexes', `${kind}.json`);
  const stampFile = `${indexFile}.fetchedAt`;
  if (fs.existsSync(indexFile) && fs.existsSync(stampFile)) {
    const fetchedAt = Number(fs.readFileSync(stampFile, 'utf8'));
    if (Number.isFinite(fetchedAt) && Date.now() - fetchedAt < INDEX_TTL_MS) {
      try {
        const entries = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as unknown;
        if (Array.isArray(entries)) {
          return { entries: entries as T[], source: 'cache' };
        }
      } catch {
        // corrupt index file — a miss, not a corruption (falls to network)
      }
    }
  }
  const url = kind === 'plugins' ? COMMUNITY_PLUGINS_URL : COMMUNITY_THEMES_URL;
  const raw = await fetchJson(url, timeoutMs);
  try {
    fs.mkdirSync(path.dirname(indexFile), { recursive: true });
    fs.writeFileSync(indexFile, JSON.stringify(raw));
    fs.writeFileSync(stampFile, String(Date.now()));
  } catch (err) {
    warnCache(`could not write index cache (${indexFile})`, err);
  }
  return { entries: (Array.isArray(raw) ? raw : []) as T[], source: 'network' };
}

export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

export interface ReleaseInfo {
  tag_name: string;
  assets?: ReleaseAsset[];
}

/**
 * The single latest-release lookup (plan 099 done criterion: exactly one
 * release-resolution path in this file). Always network — it is a few KB
 * and the sole source of truth for "latest". Returns status + parsed body
 * instead of throwing so callers keep their entry-specific error messages.
 */
export async function readLatestRelease(
  repo: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ status: number; release: ReleaseInfo | null }> {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'obsidian-demo-recorder' },
  });
  if (!res.ok) return { status: res.status, release: null };
  return { status: res.status, release: (await res.json()) as ReleaseInfo };
}

/**
 * The tag spellings a pin can name: as typed, v-prefixed, v-stripped,
 * deduped (probe-verified 2026-10-13: the Obsidian ecosystem is mixed —
 * dataview/minimal and obsidian-git 2.x publish bare semver tags,
 * obsidian-git 1.x published v-prefixed). Exact first, then v-prefix, then
 * v-strip.
 */
function tagVariants(version: string): string[] {
  const stripped = version.replace(/^v/, '');
  return [...new Set([version, `v${stripped}`, stripped])];
}

/**
 * Resolve a PINNED release by tag via the tag endpoint (plan 100). Same
 * `{ tag_name, assets }` shape as the latest lookup; throws one plain
 * error listing the tags attempted when none resolve.
 */
export async function fetchReleaseByTag(
  repo: string,
  version: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<ReleaseInfo> {
  const tried = tagVariants(version);
  for (const tag of tried) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'obsidian-demo-recorder' },
    });
    if (res.ok) return (await res.json()) as ReleaseInfo;
    if (res.status !== 404) {
      throw new Error(
        `${repo}: HTTP ${res.status} looking up release tag "${tag}" — GitHub may be rate-limiting, retry shortly`,
      );
    }
  }
  throw new Error(
    `${repo}: no release tagged ${tried.map((t) => `"${t}"`).join(' or ')} — check the repo's releases page, or drop version to install the latest release`,
  );
}

/**
 * One release-resolution path for both installers: a pinned version goes
 * through fetchReleaseByTag (resolution 'tag'), absence through the
 * always-fresh latest lookup (resolution 'latest'). `missingHint` keeps
 * each caller's historical no-release message verbatim.
 */
async function resolveRelease(
  repo: string,
  version: string | undefined,
  label: string,
  missingHint: string,
  timeoutMs: number,
): Promise<{ release: ReleaseInfo; resolution: CacheMeta['resolution'] }> {
  if (version) {
    return { release: await fetchReleaseByTag(repo, version, timeoutMs), resolution: 'tag' };
  }
  const { status, release } = await readLatestRelease(repo, timeoutMs);
  if (!release) {
    throw new Error(`${label}: no GitHub release for ${repo} (HTTP ${status})${missingHint}`);
  }
  return { release, resolution: 'latest' };
}

/**
 * Names of the cached assets for an exact tag, or null when the dir is
 * incomplete: no meta (an interrupted write), a corrupt meta, or a size
 * mismatch (a truncated file) all count as a miss.
 */
export function cachedAssets(
  kind: AssetCacheKind,
  key: string,
  tag: string,
  cacheDir: string,
): string[] | null {
  const dir = cacheTagDir(cacheDir, kind, key, tag);
  const metaFile = path.join(dir, META_FILE);
  if (!fs.existsSync(metaFile)) return null;
  let meta: CacheMeta;
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as CacheMeta;
  } catch {
    return null; // corrupt meta — a miss, not a crash
  }
  if (!Array.isArray(meta.assets) || meta.assets.length === 0) return null;
  for (const asset of meta.assets) {
    const file = path.join(dir, asset.name);
    if (!fs.existsSync(file)) return null;
    if (typeof asset.bytes === 'number' && fs.statSync(file).size !== asset.bytes) return null;
  }
  return meta.assets.map((a) => a.name);
}

/** Write one tag dir: assets FIRST, meta LAST (its absence = incomplete). */
function writeAssetCacheDir(
  dir: string,
  meta: Omit<CacheMeta, 'assets'>,
  files: Array<{ name: string; data: Buffer }>,
): void {
  fs.mkdirSync(dir, { recursive: true });
  const assets: Array<{ name: string; bytes: number }> = [];
  for (const file of files) {
    fs.writeFileSync(path.join(dir, file.name), file.data);
    assets.push({ name: file.name, bytes: file.data.length });
  }
  fs.writeFileSync(path.join(dir, META_FILE), JSON.stringify({ ...meta, assets }, null, 2));
}

/** Download-free cache write (CLI `cache fetch`/`update` and the installers). */
export function writeAssets(
  kind: AssetCacheKind,
  key: string,
  tag: string,
  repo: string,
  resolution: CacheMeta['resolution'],
  files: Array<{ name: string; data: Buffer }>,
  cacheDir: string,
): void {
  writeAssetCacheDir(
    cacheTagDir(cacheDir, kind, key, tag),
    {
      kind,
      key,
      repo,
      tag,
      resolution,
      fetchedAt: Date.now(),
    },
    files,
  );
}

/** Every complete (meta-present) cache entry, sorted kind/key/tag. */
export function listCacheEntries(cacheDir: string): CacheEntryInfo[] {
  const out: CacheEntryInfo[] = [];
  for (const kind of ['plugins', 'themes'] as const) {
    const kindDir = path.join(cacheDir, kind);
    if (!fs.existsSync(kindDir)) continue;
    for (const key of fs.readdirSync(kindDir).sort()) {
      const keyDir = path.join(kindDir, key);
      if (!fs.statSync(keyDir).isDirectory()) continue;
      for (const tag of fs.readdirSync(keyDir).sort()) {
        const dir = path.join(keyDir, tag);
        const metaFile = path.join(dir, META_FILE);
        if (!fs.existsSync(metaFile)) continue; // incomplete dir — invisible to list
        try {
          const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as CacheMeta;
          out.push({ ...meta, kind, key, tag, dir });
        } catch {
          // corrupt meta — skip (the dir is treated as a miss everywhere)
        }
      }
    }
  }
  return out;
}

// ── Shared staging tail (release → assets → cache and/or vault) ─────────────

interface PickResult {
  /** name → download URL (only present assets). */
  wanted: Array<[string, string]>;
  required: string[];
}

function pickPluginAssets(release: ReleaseInfo, ctx: string): PickResult {
  const assets = release.assets ?? [];
  const pick = (name: string): string | null =>
    assets.find((a) => a.name === name)?.browser_download_url ?? null;
  const mainUrl = pick('main.js');
  const manifestUrl = pick('manifest.json');
  if (!mainUrl || !manifestUrl) {
    const missing = [!mainUrl && 'main.js', !manifestUrl && 'manifest.json']
      .filter(Boolean)
      .join(' + ');
    throw new Error(
      `${ctx} is missing ${missing} asset(s) — stage a local build with setup.plugins: [{ id, sourceDir }]`,
    );
  }
  const wanted: Array<[string, string]> = [
    ['main.js', mainUrl],
    ['manifest.json', manifestUrl],
  ];
  const stylesUrl = pick('styles.css');
  if (stylesUrl) wanted.push(['styles.css', stylesUrl]);
  return { wanted, required: ['main.js', 'manifest.json'] };
}

function pickThemeAssets(release: ReleaseInfo, ctx: string): PickResult {
  const assets = release.assets ?? [];
  const pick = (suffix: string): string | null =>
    assets.find((a) => a.name === suffix || a.name.endsWith(suffix))?.browser_download_url ?? null;
  const cssUrl = pick('theme.css');
  if (!cssUrl) {
    throw new Error(`${ctx} has no theme.css asset — use a local { name, sourceDir } entry`);
  }
  const wanted: Array<[string, string]> = [['theme.css', cssUrl]];
  const manifestUrl = pick('manifest.json');
  if (manifestUrl) wanted.push(['manifest.json', manifestUrl]);
  return { wanted, required: ['theme.css'] };
}

async function downloadAssets(
  wanted: Array<[string, string]>,
  timeoutMs: number,
  ctx: string,
): Promise<Array<{ name: string; data: Buffer }>> {
  const files: Array<{ name: string; data: Buffer }> = [];
  for (const [name, url] of wanted) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'obsidian-demo-recorder' },
    });
    if (!res.ok) {
      throw new Error(`${ctx}: download failed ${url} → HTTP ${res.status}`);
    }
    files.push({ name, data: Buffer.from(await res.arrayBuffer()) });
  }
  return files;
}

/**
 * Stage a resolved release's assets into `destDir`, serving from the cache
 * when the tag is complete there and downloading (then writing the cache,
 * best-effort) on a miss. `latest` and pinned (plan 100) flows differ ONLY
 * in how the release was obtained and the `resolution` recorded.
 */
async function stageAssets(args: {
  kind: AssetCacheKind;
  key: string;
  repo: string;
  tag: string;
  pick: PickResult;
  destDir: string;
  cacheDir: string;
  timeoutMs: number;
  resolution: CacheMeta['resolution'];
  ctx: string;
}): Promise<void> {
  fs.mkdirSync(args.destDir, { recursive: true });

  const cached = cachedAssets(args.kind, args.key, args.tag, args.cacheDir);
  const complete = cached !== null && args.pick.required.every((name) => cached.includes(name));
  if (complete) {
    const tagDir = cacheTagDir(args.cacheDir, args.kind, args.key, args.tag);
    for (const name of cached!) {
      fs.copyFileSync(path.join(tagDir, name), path.join(args.destDir, name));
    }
    return;
  }

  const files = await downloadAssets(args.pick.wanted, args.timeoutMs, args.ctx);
  for (const file of files) {
    fs.writeFileSync(path.join(args.destDir, file.name), file.data);
  }
  try {
    writeAssets(args.kind, args.key, args.tag, args.repo, args.resolution, files, args.cacheDir);
  } catch (err) {
    // Best-effort write: the staging above already succeeded (design decision 4).
    warnCache(`could not write ${args.kind}/${args.key}/${args.tag}`, err);
  }
}

// ── Installers ──────────────────────────────────────────────────────────────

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
  timeoutMsOrOpts:
    number | ({ timeoutMs?: number; cacheDir?: string; version?: string } & CacheOpts) = 30_000,
): Promise<void> {
  const opts: { timeoutMs?: number; cacheDir?: string; version?: string } =
    typeof timeoutMsOrOpts === 'number' ? { timeoutMs: timeoutMsOrOpts } : timeoutMsOrOpts;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheDir = resolveCacheDir(opts.cacheDir);
  const { entries } = await readIndex<CommunityThemeEntry>('themes', cacheDir, timeoutMs);
  const entry = resolveCommunityThemeEntry(entries, themeName);

  const { release, resolution } = await resolveRelease(
    entry.repo,
    opts.version,
    `theme "${themeName}"`,
    ' — the theme may publish on a branch instead; use a local { name, sourceDir } entry',
    timeoutMs,
  );
  const pick = pickThemeAssets(
    release,
    opts.version
      ? `theme "${themeName}": release ${opts.version} of ${entry.repo}`
      : `theme "${themeName}": latest release of ${entry.repo}`,
  );

  await stageAssets({
    kind: 'themes',
    key: entry.name,
    repo: entry.repo,
    tag: release.tag_name,
    pick,
    destDir: path.join(vaultDir, '.obsidian', 'themes', entry.name),
    cacheDir,
    timeoutMs,
    resolution,
    ctx: `theme "${themeName}"`,
  });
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
  opts: {
    enabled?: boolean;
    timeoutMs?: number;
    cacheDir?: string;
    version?: string;
  } & CacheOpts = {},
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheDir = resolveCacheDir(opts.cacheDir);

  const { entries } = await readIndex('plugins', cacheDir, timeoutMs);
  const entry = resolveCommunityPluginEntry(entries, idOrName);

  const { release, resolution } = await resolveRelease(
    entry.repo,
    opts.version,
    `plugin "${entry.id}"`,
    ` — stage a local build with setup.plugins: [{ id: "${entry.id}", sourceDir }]`,
    timeoutMs,
  );
  const pick = pickPluginAssets(
    release,
    opts.version
      ? `plugin "${entry.id}": release ${opts.version} of ${entry.repo}`
      : `plugin "${entry.id}": latest release of ${entry.repo}`,
  );

  await stageAssets({
    kind: 'plugins',
    key: entry.id,
    repo: entry.repo,
    tag: release.tag_name,
    pick,
    destDir: path.join(vaultDir, '.obsidian', 'plugins', entry.id),
    cacheDir,
    timeoutMs,
    resolution,
    ctx: `plugin "${entry.id}"`,
  });

  if (opts.enabled !== false) registerPlugin(vaultDir, entry.id);
  return entry.id;
}

// ── `odr cache` command surface (fail-loud; the CLI must not reimplement
//    resolution — one resolution policy lives here) ─────────────────────────

/**
 * Resolve a plugin/theme by id-or-name and download its LATEST release
 * assets into the cache (no vault involved). Fails loud on anything.
 */
export async function cacheFetchLatest(
  kind: AssetCacheKind,
  idOrName: string,
  opts: CacheOpts = {},
): Promise<CacheEntryInfo> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheDir = resolveCacheDir(opts.cacheDir);
  const { entries } = await readIndex(kind, cacheDir, timeoutMs);

  let key: string;
  let repo: string;
  let tag: string;
  let pick: PickResult;
  if (kind === 'plugins') {
    const entry = resolveCommunityPluginEntry(entries, idOrName);
    key = entry.id;
    repo = entry.repo;
    const { status, release } = await readLatestRelease(repo, timeoutMs);
    if (!release) {
      throw new Error(`plugin "${idOrName}": no GitHub release for ${repo} (HTTP ${status})`);
    }
    tag = release.tag_name;
    pick = pickPluginAssets(release, `plugin "${key}": latest release of ${repo}`);
  } else {
    const themeEntries = entries as unknown as CommunityThemeEntry[];
    const entry = resolveCommunityThemeEntry(themeEntries, idOrName);
    key = entry.name;
    repo = entry.repo;
    const { status, release } = await readLatestRelease(repo, timeoutMs);
    if (!release) {
      throw new Error(`theme "${idOrName}": no GitHub release for ${repo} (HTTP ${status})`);
    }
    tag = release.tag_name;
    pick = pickThemeAssets(release, `theme "${key}": latest release of ${repo}`);
  }

  const cached = cachedAssets(kind, key, tag, cacheDir);
  const complete = cached !== null && pick.required.every((name) => cached.includes(name));
  if (!complete) {
    const label = kind === 'plugins' ? `plugin "${key}"` : `theme "${key}"`;
    const files = await downloadAssets(pick.wanted, timeoutMs, label);
    writeAssets(kind, key, tag, repo, 'latest', files, cacheDir); // fail loud (CLI)
  }

  const stored = listCacheEntries(cacheDir).find(
    (e) => e.kind === kind && e.key === key && e.tag === tag,
  );
  if (!stored) {
    throw new Error(
      `cache write did not produce ${kind}/${key}/${tag} — is the cache dir writable?`,
    );
  }
  return stored;
}

/**
 * Re-resolve every `latest` entry and move it forward to a new tag,
 * deleting the superseded tag dir. `resolution: 'tag'` entries (plan 100's
 * pins) are NEVER touched.
 */
export async function cacheUpdateLatest(
  opts: CacheOpts & { select?: { kind?: AssetCacheKind; key?: string } } = {},
): Promise<{ updated: string[]; unchanged: string[] }> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cacheDir = resolveCacheDir(opts.cacheDir);
  const updated: string[] = [];
  const unchanged: string[] = [];

  let entries = listCacheEntries(cacheDir);
  if (opts.select?.kind || opts.select?.key) {
    const select = opts.select;
    const matched = entries.filter(
      (e) => (!select.kind || e.kind === select.kind) && (!select.key || e.key === select.key),
    );
    if (matched.length === 0) {
      const label = [select.kind, select.key].filter(Boolean).join('/') || 'entries';
      throw new Error(`nothing cached for ${label} — run \`odr cache list\``);
    }
    entries = matched;
  }

  for (const entry of entries) {
    if (entry.resolution !== 'latest') continue; // pins are the user's choice
    const { status, release } = await readLatestRelease(entry.repo, timeoutMs);
    if (!release) {
      throw new Error(
        `cache update: no GitHub release for ${entry.repo} (HTTP ${status}) — ${entry.kind}/${entry.key}`,
      );
    }
    if (release.tag_name === entry.tag) {
      unchanged.push(`${entry.kind}/${entry.key}:${entry.tag}`);
      continue;
    }
    const pick =
      entry.kind === 'plugins'
        ? pickPluginAssets(release, `plugin "${entry.key}": latest release of ${entry.repo}`)
        : pickThemeAssets(release, `theme "${entry.key}": latest release of ${entry.repo}`);
    const files = await downloadAssets(pick.wanted, timeoutMs, `${entry.kind} "${entry.key}"`);
    writeAssets(entry.kind, entry.key, release.tag_name, entry.repo, 'latest', files, cacheDir);
    // The old dir holds ONLY this entry's meta (a pin sharing the tag would
    // share the dir, and would simply re-download on its next install).
    fs.rmSync(entry.dir, { recursive: true, force: true });
    const keyDir = path.dirname(entry.dir);
    if (fs.readdirSync(keyDir).length === 0) fs.rmdirSync(keyDir);
    updated.push(`${entry.kind}/${entry.key}:${entry.tag} → ${release.tag_name}`);
  }
  return { updated, unchanged };
}

/**
 * Remove one key's cached tag(s). Pure fs, fail loud on an unknown key —
 * its whole job is being explicit about what is stored.
 */
export function cacheRemove(
  kind: AssetCacheKind,
  key: string,
  version: string | undefined,
  cacheDir: string,
): string[] {
  const keyDir = path.join(cacheDir, kind, key);
  if (!fs.existsSync(keyDir)) {
    throw new Error(`nothing cached for ${kind}/${key} — run \`odr cache list\``);
  }
  if (version) {
    const tagDir = path.join(keyDir, version);
    if (!fs.existsSync(tagDir)) {
      throw new Error(`nothing cached for ${kind}/${key}@${version} — run \`odr cache list\``);
    }
    fs.rmSync(tagDir, { recursive: true, force: true });
    if (fs.readdirSync(keyDir).length === 0) fs.rmdirSync(keyDir);
    return [`${kind}/${key}:${version}`];
  }
  const tags = fs
    .readdirSync(keyDir)
    .filter((name) => fs.statSync(path.join(keyDir, name)).isDirectory());
  fs.rmSync(keyDir, { recursive: true, force: true });
  return tags.map((tag) => `${kind}/${key}:${tag}`);
}
