import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  COMMUNITY_PLUGINS_URL,
  COMMUNITY_THEMES_URL,
  writeAssets,
} from '../src/community-assets.js';
import { run } from '../src/commands/cache.js';

/**
 * Plan 099 Step 6 — `odr cache` command surface (mock fetch + tmp dir).
 *
 * Load-bearing assertions:
 * (d) the CLI's update respects the latest/tag split — it moves a `latest`
 *     entry forward and NEVER touches a `resolution: 'tag'` entry,
 * plus fetch → list → remove round-trip and the exit-code-1 plain-error
 * path through the real cli.ts wrapper.
 */

const DATAVIEW = 'blacksmithgu/obsidian-dataview';

let tags: Record<string, string[]>;
let calls: string[];
let tmp: string;
let out: string[];
let errs: string[];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function stubFetch(): void {
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url === COMMUNITY_PLUGINS_URL) {
      return json([{ id: 'dataview', name: 'Dataview', repo: DATAVIEW }]);
    }
    if (url === COMMUNITY_THEMES_URL) return json([]);
    const m = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/releases\/latest$/);
    if (m) {
      const tag = tags[m[1]]?.[0];
      return tag
        ? json({
            tag_name: tag,
            assets: ['main.js', 'manifest.json'].map((name) => ({
              name,
              browser_download_url: `https://dl.example/${m[1]}/${tag}/${name}`,
            })),
          })
        : json({ message: 'Not Found' }, 404);
    }
    if (url.startsWith('https://dl.example/')) return new Response(`bytes:${url}`);
    throw new Error(`unexpected fetch in test: ${url}`);
  });
}

describe('odr cache command (plan 099)', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-cache-'));
    process.env.ODR_CACHE_DIR = tmp;
    tags = { [DATAVIEW]: ['1.0.0'] };
    calls = [];
    out = [];
    errs = [];
    stubFetch();
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      out.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errs.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.ODR_CACHE_DIR;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('fetch → list shows the entry; remove → list empty', async () => {
    await run('fetch', ['plugins', 'dataview']);
    expect(out.join('\n')).toContain('✓ cached plugins/dataview:1.0.0');
    expect(fs.existsSync(path.join(tmp, 'plugins', 'dataview', '1.0.0'))).toBe(true);

    out = [];
    await run('list', []);
    const listed = out.join('\n');
    expect(listed).toContain('plugins');
    expect(listed).toContain('dataview');
    expect(listed).toContain('1.0.0');
    expect(listed).toContain('latest');

    out = [];
    await run('remove', ['plugins', 'dataview']);
    expect(out.join('\n')).toContain('✓ removed plugins/dataview:1.0.0');
    expect(fs.existsSync(path.join(tmp, 'plugins', 'dataview'))).toBe(false);

    out = [];
    await run('list', []);
    expect(out.join('\n')).toContain('cache empty');
  });

  it('remove unknown key → exit-code-1 path with a plain one-line message', async () => {
    const { program } = await import('../src/cli.js');
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit:${code}`);
    }) as never);

    await expect(
      program.parseAsync(['cache', 'remove', 'plugins', 'nope'], { from: 'user' }),
    ).rejects.toThrow('exit:1');
    expect(exitSpy).toHaveBeenCalledWith(1);

    expect(errs).toHaveLength(1);
    expect(errs[0]).toBe('✗ nothing cached for plugins/nope — run `odr cache list`');
    expect(errs[0]).not.toContain('\n'); // plain line, no stack trace
  });

  it('update moves a latest entry to a new tag and deletes the old dir', async () => {
    await run('fetch', ['plugins', 'dataview']);
    expect(fs.existsSync(path.join(tmp, 'plugins', 'dataview', '1.0.0'))).toBe(true);

    tags[DATAVIEW] = ['1.1.0']; // upstream releases a new tag
    out = [];
    await run('update', []);
    expect(out.join('\n')).toContain('✓ updated plugins/dataview:1.0.0 → 1.1.0');

    expect(fs.existsSync(path.join(tmp, 'plugins', 'dataview', '1.0.0'))).toBe(false); // superseded dir gone
    expect(
      fs.existsSync(path.join(tmp, 'plugins', 'dataview', '1.1.0', '.odr-cache-meta.json')),
    ).toBe(true);

    out = [];
    await run('list', []);
    expect(out.join('\n')).toContain('1.1.0');
    expect(out.join('\n')).not.toContain('1.0.0');
  });

  it("update never touches resolution: 'tag' entries (seeded by hand)", async () => {
    // A pinned entry: resolution 'tag' — the user's explicit choice.
    writeAssets(
      'plugins',
      'pinned-thing',
      '2.0.0',
      'acme/pinned-thing',
      'tag',
      [{ name: 'main.js', data: Buffer.from('pinned-bytes') }],
      tmp,
    );
    const metaFile = path.join(tmp, 'plugins', 'pinned-thing', '2.0.0', '.odr-cache-meta.json');
    const before = fs.readFileSync(metaFile, 'utf8');

    out = [];
    await run('update', []);

    // No release lookup happened at all (nothing is 'latest'), and the
    // pinned dir is byte-identical.
    expect(calls.filter((u) => u.includes('releases/latest'))).toHaveLength(0);
    expect(out.join('\n')).toContain('nothing to update');
    expect(fs.readFileSync(metaFile, 'utf8')).toBe(before);
    expect(
      fs.readFileSync(path.join(tmp, 'plugins', 'pinned-thing', '2.0.0', 'main.js'), 'utf8'),
    ).toBe('pinned-bytes');
  });
});
