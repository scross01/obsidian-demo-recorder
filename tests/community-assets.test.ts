import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  COMMUNITY_PLUGINS_URL,
  COMMUNITY_THEMES_URL,
  cacheUpdateLatest,
  defaultCacheDir,
  installCommunityPlugin,
  installCommunityTheme,
  readIndex,
} from '../src/community-assets.js';

/**
 * Plan 099 Step 6 — community asset cache (mock fetch + real tmp fs).
 *
 * Load-bearing assertions:
 * (a) cache-hit installation performs no asset downloads,
 * (b) meta-last ordering means an interrupted write is a miss, not a
 *     corruption (assets-without-meta → treated as a miss),
 * (c) a broken cache never fails an install (best-effort write),
 * (d) the index disk-cache TTL behaves (fetch once, refetch when expired).
 *
 * Plan 100 additions — pinning load-bearing assertions:
 * (e) the pinned URL is `releases/tags/`, never `releases/latest`,
 * (f) the v-fallback order is exact → v-prefixed → v-stripped,
 * (g) two versions of one plugin coexist and install selectively,
 * (h) `cache update` never touches `resolution: 'tag'` entries.
 */

const DATAVIEW = 'blacksmithgu/obsidian-dataview';
const THEME_REPO = 'nomad-developer/shimmering-focus';

const PLUGIN_INDEX = [{ id: 'dataview', name: 'Dataview', repo: DATAVIEW }];
const THEME_INDEX = [{ name: 'Shimmering Focus', repo: THEME_REPO }];

let tags: Record<string, string[]>; // repo → available release tags (first = latest)
let calls: string[]; // every URL fetched, in order
let tmp: string;
let cacheDir: string;
let vault: string;

const assetCalls = (): string[] => calls.filter((u) => u.startsWith('https://dl.example/'));
const indexCalls = (): string[] => calls.filter((u) => u === COMMUNITY_PLUGINS_URL);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function releaseFor(repo: string, tag: string): unknown {
  const asset = (name: string) => ({
    name,
    browser_download_url: `https://dl.example/${repo}/${tag}/${name}`,
  });
  if (repo === THEME_REPO) {
    return { tag_name: tag, assets: [asset('theme.css'), asset('manifest.json')] };
  }
  return {
    tag_name: tag,
    assets: [asset('main.js'), asset('manifest.json'), asset('styles.css')],
  };
}

/** Route the world: indexes, releases/latest, releases/tags, asset bytes. */
function stubFetch(): void {
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url === COMMUNITY_PLUGINS_URL) return json(PLUGIN_INDEX);
    if (url === COMMUNITY_THEMES_URL) return json(THEME_INDEX);

    let m = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/latest$/);
    if (m) {
      const tag = tags[m[1]]?.[0];
      return tag ? json(releaseFor(m[1], tag)) : json({ message: 'Not Found' }, 404);
    }
    m = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/tags\/(.+)$/);
    if (m) {
      return tags[m[1]]?.includes(m[2])
        ? json(releaseFor(m[1], m[2]))
        : json({ message: 'Not Found' }, 404);
    }
    if (url.startsWith('https://dl.example/')) {
      // Content derives from the URL so tests can assert marker bytes.
      return new Response(`bytes:${url}`);
    }
    throw new Error(`unexpected fetch in test: ${url}`);
  });
}

const META = (dir: string, ...rest: string[]): string =>
  path.join(dir, ...rest, '.odr-cache-meta.json');

describe('community asset cache (plan 099)', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-ca-'));
    cacheDir = path.join(tmp, 'cache');
    vault = path.join(tmp, 'vault');
    fs.mkdirSync(vault, { recursive: true });
    tags = { [DATAVIEW]: ['0.5.70'], [THEME_REPO]: ['1.2.3'] };
    calls = [];
    stubFetch();
    vi.spyOn(console, 'log').mockImplementation(() => {}); // silence warnCache lines
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (fs.existsSync(cacheDir)) fs.chmodSync(cacheDir, 0o755); // test 6 restores
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('index disk-cache: fetches once, serves within TTL, refetches when expired', async () => {
    const first = await readIndex('plugins', cacheDir);
    expect(first.source).toBe('network');
    expect(first.entries).toEqual(PLUGIN_INDEX);
    expect(indexCalls()).toHaveLength(1);

    const second = await readIndex('plugins', cacheDir);
    expect(second.source).toBe('cache');
    expect(indexCalls()).toHaveLength(1); // served from disk

    // Expire the stamp (2h old > 1h TTL) → network again
    const stamp = path.join(cacheDir, 'indexes', 'plugins.json.fetchedAt');
    fs.writeFileSync(stamp, String(Date.now() - 2 * 60 * 60 * 1000));
    const third = await readIndex('plugins', cacheDir);
    expect(third.source).toBe('network');
    expect(indexCalls()).toHaveLength(2);
  });

  it('plugin install cache-miss: downloads and writes the cache dir (meta + assets)', async () => {
    const id = await installCommunityPlugin(vault, 'dataview', { cacheDir });
    expect(id).toBe('dataview');

    // Vault staged
    const vaultPlugin = path.join(vault, '.obsidian', 'plugins', 'dataview');
    for (const f of ['main.js', 'manifest.json', 'styles.css']) {
      expect(fs.existsSync(path.join(vaultPlugin, f))).toBe(true);
    }

    // Cache written: tag dir named after the release tag, assets + meta present
    expect(assetCalls().length).toBeGreaterThanOrEqual(3);
    const tagDir = path.join(cacheDir, 'plugins', 'dataview', '0.5.70');
    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'plugins', 'dataview', '0.5.70'), 'utf8'),
    );
    expect(meta.kind).toBe('plugins');
    expect(meta.key).toBe('dataview');
    expect(meta.tag).toBe('0.5.70');
    expect(meta.resolution).toBe('latest');
    expect(meta.assets.map((a: { name: string }) => a.name).sort()).toEqual([
      'main.js',
      'manifest.json',
      'styles.css',
    ]);
    for (const a of meta.assets as Array<{ name: string; bytes: number }>) {
      expect(fs.statSync(path.join(tagDir, a.name)).size).toBe(a.bytes);
    }
  });

  it('plugin install cache-hit (same tag): ZERO asset fetches, release JSON still checked', async () => {
    await installCommunityPlugin(vault, 'dataview', { cacheDir });

    const vault2 = path.join(tmp, 'vault2');
    calls = [];
    const id = await installCommunityPlugin(vault2, 'dataview', { cacheDir });
    expect(id).toBe('dataview');

    // (a) load-bearing: no asset bytes downloaded
    expect(assetCalls()).toHaveLength(0);
    // "latest" is still re-resolved fresh (small JSON), index came from disk
    expect(calls.filter((u) => u.includes('releases/latest'))).toHaveLength(1);
    expect(indexCalls()).toHaveLength(0);

    const staged = path.join(vault2, '.obsidian', 'plugins', 'dataview');
    expect(fs.readFileSync(path.join(staged, 'main.js'), 'utf8')).toContain('0.5.70');
  });

  it('theme install: cache-miss downloads, cache-hit copies with zero fetches', async () => {
    await installCommunityTheme(vault, 'Shimmering Focus', { cacheDir });
    const vaultTheme = path.join(vault, '.obsidian', 'themes', 'Shimmering Focus');
    expect(fs.existsSync(path.join(vaultTheme, 'theme.css'))).toBe(true);
    expect(fs.existsSync(META(cacheDir, 'themes', 'Shimmering Focus', '1.2.3'))).toBe(true);
    expect(assetCalls().length).toBeGreaterThanOrEqual(1);

    const vault2 = path.join(tmp, 'vault2');
    calls = [];
    await installCommunityTheme(vault2, 'Shimmering Focus', { cacheDir });
    expect(assetCalls()).toHaveLength(0);
    expect(
      fs.existsSync(path.join(vault2, '.obsidian', 'themes', 'Shimmering Focus', 'theme.css')),
    ).toBe(true);
  });

  it('assets without meta (interrupted write) → treated as a MISS, then healed', async () => {
    // Seed a tag dir with asset bytes but no meta — what an interrupted
    // (meta-last) write leaves behind. Must be a miss, never a corruption.
    const tagDir = path.join(cacheDir, 'plugins', 'dataview', '0.5.70');
    fs.mkdirSync(tagDir, { recursive: true });
    fs.writeFileSync(path.join(tagDir, 'main.js'), 'truncated-leftover');
    fs.writeFileSync(path.join(tagDir, 'manifest.json'), '{}');

    await installCommunityPlugin(vault, 'dataview', { cacheDir });

    expect(assetCalls().length).toBeGreaterThanOrEqual(2); // re-downloaded
    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'plugins', 'dataview', '0.5.70'), 'utf8'),
    );
    expect(meta.assets.length).toBeGreaterThanOrEqual(2); // healed: meta now present
    const staged = path.join(vault, '.obsidian', 'plugins', 'dataview');
    expect(fs.readFileSync(path.join(staged, 'main.js'), 'utf8')).toContain('bytes:'); // fresh bytes
  });

  it('cache write failure (read-only dir) → install still succeeds with one warning', async () => {
    const logSpy = vi.mocked(console.log);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.chmodSync(cacheDir, 0o555);
    try {
      await installCommunityPlugin(vault, 'dataview', { cacheDir });
    } finally {
      fs.chmodSync(cacheDir, 0o755);
    }

    // (c) load-bearing: the recording path never fails on a broken cache
    const staged = path.join(vault, '.obsidian', 'plugins', 'dataview');
    expect(fs.existsSync(path.join(staged, 'main.js'))).toBe(true);
    expect(fs.existsSync(path.join(staged, 'manifest.json'))).toBe(true);
    // …but the failure is surfaced, not silent
    const warnings = logSpy.mock.calls
      .map((c) => String(c[0]))
      .filter((l) => l.startsWith('⚠ asset cache:'));
    expect(warnings.length).toBeGreaterThanOrEqual(1);
  });

  it('defaultCacheDir honors ODR_CACHE_DIR, else ~/.cache/obsidian-demo-recorder', () => {
    const saved = process.env.ODR_CACHE_DIR;
    try {
      process.env.ODR_CACHE_DIR = '/tmp/odr-test-cache';
      expect(defaultCacheDir()).toBe('/tmp/odr-test-cache');
      delete process.env.ODR_CACHE_DIR;
      expect(defaultCacheDir()).toContain(path.join('.cache', 'obsidian-demo-recorder'));
    } finally {
      if (saved === undefined) delete process.env.ODR_CACHE_DIR;
      else process.env.ODR_CACHE_DIR = saved;
    }
  });

  // ── plan 100: version pinning ─────────────────────────────────────────

  it('pinned plugin install: hits releases/tags/<tag> (never latest), meta says resolution tag', async () => {
    tags[DATAVIEW] = ['0.5.70', '0.5.59']; // latest first — the pin must select its own
    const id = await installCommunityPlugin(vault, 'dataview', { cacheDir, version: '0.5.59' });
    expect(id).toBe('dataview');

    // (e) load-bearing: the pinned URL is releases/tags/, no latest lookup
    expect(calls.filter((u) => u.includes('releases/latest'))).toHaveLength(0);
    expect(calls.some((u) => u.endsWith('/releases/tags/0.5.59'))).toBe(true);

    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'plugins', 'dataview', '0.5.59'), 'utf8'),
    );
    expect(meta.tag).toBe('0.5.59');
    expect(meta.resolution).toBe('tag');
    const staged = path.join(vault, '.obsidian', 'plugins', 'dataview');
    expect(fs.readFileSync(path.join(staged, 'main.js'), 'utf8')).toContain('/0.5.59/'); // pin bytes, not latest
  });

  it('v-prefix fallback: exact tag 404s → v<version> 200s → installs under the v tag', async () => {
    tags[DATAVIEW] = ['0.5.70', 'v9.9.9']; // the repo published the v-prefixed spelling
    await installCommunityPlugin(vault, 'dataview', { cacheDir, version: '9.9.9' });

    // (f) load-bearing: ladder order exact → v-prefixed
    const tagUrls = calls.filter((u) => u.includes('/releases/tags/'));
    expect(tagUrls[0].endsWith('/releases/tags/9.9.9')).toBe(true);
    expect(tagUrls[1].endsWith('/releases/tags/v9.9.9')).toBe(true);

    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'plugins', 'dataview', 'v9.9.9'), 'utf8'),
    );
    expect(meta.tag).toBe('v9.9.9');
    expect(meta.resolution).toBe('tag');
    expect(
      fs.readFileSync(path.join(vault, '.obsidian', 'plugins', 'dataview', 'main.js'), 'utf8'),
    ).toContain('/v9.9.9/');
  });

  it('all tag spellings 404 → one plain error listing the tags tried', async () => {
    tags[DATAVIEW] = ['0.5.70']; // no 9.9.9 in any spelling
    await expect(
      installCommunityPlugin(vault, 'dataview', { cacheDir, version: '9.9.9' }),
    ).rejects.toThrow(/no release tagged "9\.9\.9" or "v9\.9\.9"/);
  });

  it('multi-version cache: pinned versions coexist; a pin installs its exact bytes', async () => {
    tags[DATAVIEW] = ['1.1.0', '1.0.0'];
    await installCommunityPlugin(vault, 'dataview', { cacheDir, version: '1.0.0' });
    const vault2 = path.join(tmp, 'vault2');
    await installCommunityPlugin(vault2, 'dataview', { cacheDir, version: '1.1.0' });

    // (g) load-bearing: both tag dirs coexist — pins never evict each other
    expect(fs.existsSync(META(cacheDir, 'plugins', 'dataview', '1.0.0'))).toBe(true);
    expect(fs.existsSync(META(cacheDir, 'plugins', 'dataview', '1.1.0'))).toBe(true);

    // …and a repeat pin is served from cache with its own version's bytes
    calls = [];
    const vault3 = path.join(tmp, 'vault3');
    await installCommunityPlugin(vault3, 'dataview', { cacheDir, version: '1.0.0' });
    expect(assetCalls()).toHaveLength(0);
    const staged = path.join(vault3, '.obsidian', 'plugins', 'dataview');
    expect(fs.readFileSync(path.join(staged, 'main.js'), 'utf8')).toContain('/1.0.0/');
    expect(fs.readFileSync(path.join(staged, 'main.js'), 'utf8')).not.toContain('/1.1.0/');
  });

  it('latest + pinned at the same tag: one download total across two installs', async () => {
    tags[DATAVIEW] = ['2.0.0'];
    await installCommunityPlugin(vault, 'dataview', { cacheDir }); // latest → 2.0.0, downloads
    expect(assetCalls().length).toBeGreaterThanOrEqual(3);

    const vault2 = path.join(tmp, 'vault2');
    calls = [];
    await installCommunityPlugin(vault2, 'dataview', { cacheDir, version: '2.0.0' });
    // Cache read never filters on resolution — same-tag bytes are identical
    // by construction (DD4), so the pin is served without re-downloading.
    expect(assetCalls()).toHaveLength(0);
    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'plugins', 'dataview', '2.0.0'), 'utf8'),
    );
    expect(meta.resolution).toBe('latest'); // the shared dir stays as written by the latest fetch
  });

  it("cache update never touches a pinned (resolution: 'tag') entry", async () => {
    tags[DATAVIEW] = ['3.0.0'];
    await installCommunityPlugin(vault, 'dataview', { cacheDir, version: '3.0.0' });
    const metaFile = META(cacheDir, 'plugins', 'dataview', '3.0.0');
    const before = fs.readFileSync(metaFile, 'utf8');

    calls = [];
    const { updated, unchanged } = await cacheUpdateLatest({ cacheDir });
    // (h) load-bearing: not even "already latest" — pins are the user's choice
    expect(updated).toHaveLength(0);
    expect(unchanged).toHaveLength(0);
    expect(calls.filter((u) => u.includes('releases/latest'))).toHaveLength(0);
    expect(fs.readFileSync(metaFile, 'utf8')).toBe(before);
  });

  it('pinned theme install: releases/tags lookup, meta resolution tag', async () => {
    tags[THEME_REPO] = ['1.2.3', '1.2.0'];
    await installCommunityTheme(vault, 'Shimmering Focus', { cacheDir, version: '1.2.0' });

    expect(calls.some((u) => u.endsWith('/releases/tags/1.2.0'))).toBe(true);
    const meta = JSON.parse(
      fs.readFileSync(META(cacheDir, 'themes', 'Shimmering Focus', '1.2.0'), 'utf8'),
    );
    expect(meta.resolution).toBe('tag');
    expect(
      fs.existsSync(path.join(vault, '.obsidian', 'themes', 'Shimmering Focus', 'theme.css')),
    ).toBe(true);
  });
});
