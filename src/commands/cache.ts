import {
  cacheFetchLatest,
  cacheRemove,
  cacheUpdateLatest,
  defaultCacheDir,
  listCacheEntries,
  type AssetCacheKind,
  type CacheEntryInfo,
} from '../community-assets.js';

/**
 * `odr cache` — explicit control over the community asset cache under
 * ~/.cache/obsidian-demo-recorder (ODR_CACHE_DIR overrides). Recording
 * itself treats the cache as best-effort; this command is the fail-loud
 * surface (plan 099 design decision 4). `record --no-cache` stays
 * video-only and does not interact with this store.
 */

function parseKind(kind: string): AssetCacheKind {
  if (kind === 'plugins' || kind === 'themes') return kind;
  throw new Error(`unknown kind "${kind}" — expected "plugins" or "themes"`);
}

function humanBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function humanAge(fetchedAt: number): string {
  const ms = Date.now() - fetchedAt;
  if (!Number.isFinite(ms) || ms < 0) return '?';
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function entrySize(entry: CacheEntryInfo): number {
  return entry.assets.reduce((sum, a) => sum + (a.bytes ?? 0), 0);
}

/** Plain-text table (kind, key, tag, resolution, size, age) — no new deps. */
export function formatList(entries: CacheEntryInfo[], cacheDir: string): string {
  if (entries.length === 0) return `cache empty (${cacheDir})`;
  const rows = entries.map((e) => [
    e.kind,
    e.key,
    e.tag,
    e.resolution,
    humanBytes(entrySize(e)),
    humanAge(e.fetchedAt),
  ]);
  const header = ['KIND', 'KEY', 'TAG', 'RESOLUTION', 'SIZE', 'AGE'];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]): string =>
    cells
      .map((c, i) => c.padEnd(widths[i]))
      .join('  ')
      .trimEnd();
  return [header, ...rows].map(line).join('\n');
}

export interface CacheCliOpts {
  kind?: string;
  version?: string;
}

/**
 * Subcommand dispatch (wired from cli.ts). Throws plain errors; the CLI
 * wrapper prints `✗ <message>` and exits 1.
 */
export async function run(
  subcommand: 'list' | 'fetch' | 'update' | 'remove',
  args: string[],
  opts: CacheCliOpts = {},
): Promise<void> {
  const cacheDir = defaultCacheDir();

  if (subcommand === 'list') {
    const filter = opts.kind ? parseKind(opts.kind) : undefined;
    const entries = listCacheEntries(cacheDir).filter((e) => !filter || e.kind === filter);
    console.log(formatList(entries, cacheDir));
    return;
  }

  if (subcommand === 'fetch') {
    const [kindRaw, idOrName] = args;
    if (!kindRaw || !idOrName)
      throw new Error('usage: odr cache fetch <plugins|themes> <id-or-name>');
    const kind = parseKind(kindRaw);
    const entry = await cacheFetchLatest(kind, idOrName, { cacheDir });
    console.log(
      `✓ cached ${entry.kind}/${entry.key}:${entry.tag} (${humanBytes(entrySize(entry))})`,
    );
    return;
  }

  if (subcommand === 'update') {
    const [kindRaw, key] = args;
    if (!!kindRaw !== !!key) {
      throw new Error('usage: odr cache update [<plugins|themes> <id-or-name>]');
    }
    const select = kindRaw ? { kind: parseKind(kindRaw), key } : undefined;
    const { updated, unchanged } = await cacheUpdateLatest({ cacheDir, select });
    for (const line of updated) console.log(`✓ updated ${line}`);
    for (const line of unchanged) console.log(`· ${line} already latest`);
    if (updated.length === 0 && unchanged.length === 0) console.log('nothing to update');
    return;
  }

  // remove
  const [kindRaw, key] = args;
  if (!kindRaw || !key)
    throw new Error('usage: odr cache remove <plugins|themes> <id-or-name> [--version <tag>]');
  const kind = parseKind(kindRaw);
  const removed = cacheRemove(kind, key, opts.version, cacheDir);
  for (const line of removed) console.log(`✓ removed ${line}`);
}
