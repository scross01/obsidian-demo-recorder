import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { resolvePortOption } from '../src/commands/editor.js';

/**
 * `review` command tests (plan 064). The preflight is the part that matters:
 * "there is nothing to review" must be a plain error with a fix named, not an
 * empty panel in a browser. The browser is injected (`openFn`) so no test
 * spawns one, and the returned server handle is closed in afterEach.
 */

const SCRIPT_CONTENT = '// review fixture script v1\n';
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

describe('review command (plan 064)', () => {
  let tmpDir: string;
  let scriptPath: string;
  let outputDir: string;
  let run: (
    script: string,
    opts?: { port?: string; outputDir?: string; openFn?: (url: string) => void },
  ) => Promise<{ close(): Promise<void>; port: number }>;
  let opened: string[];
  let logs: string[];
  let errors: string[];
  let server: { close(): Promise<void> } | null = null;

  const writeVideo = (name = 'demo.mp4'): void => {
    fs.writeFileSync(path.join(outputDir, name), 'mp4-bytes');
  };
  const writeSidecar = (hash: string, video = 'demo.mp4'): void => {
    fs.writeFileSync(
      path.join(outputDir, 'timeline.json'),
      JSON.stringify({ script: { hash }, video: { file: video, captureMs: 4200 }, markers: [] }),
    );
  };

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-review-'));
    scriptPath = path.join(tmpDir, 'demo.ts');
    fs.writeFileSync(scriptPath, SCRIPT_CONTENT);
    outputDir = path.join(tmpDir, 'takes');
    fs.mkdirSync(outputDir, { recursive: true });

    opened = [];
    logs = [];
    errors = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(String(args[0]));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(String(args[0]));
    });

    const mod = await import('../src/commands/review.js');
    run = (script, opts = {}) =>
      mod
        .run(script, {
          // Port 0 = ephemeral, so a busy 9345 never affects the suite.
          port: '0',
          outputDir,
          openFn: (url) => opened.push(url),
          ...opts,
        })
        .then((s) => {
          server = s;
          return s;
        });
  });

  afterEach(async () => {
    await server?.close();
    server = null;
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const exits = (code: number) =>
    vi.spyOn(process, 'exit').mockImplementation(((c?: number) => {
      throw new Error(`process.exit:${c ?? code}`);
    }) as never);

  it('no recording → plain error naming record, exit 1, NO browser', async () => {
    const exitSpy = exits(1);

    await expect(run(scriptPath)).rejects.toThrow('process.exit:1');

    expect(errors[0]).toContain('✗ No recording to review in');
    expect(errors.join('\n')).toContain('obsidian-demo-recorder record');
    // The whole point: nothing opened.
    expect(opened).toEqual([]);
    expect(logs.some((l) => l.startsWith('▸ Review:'))).toBe(false);
    exitSpy.mockRestore();
  });

  it('only a .raw.mp4 present → still refused (the cache capture is not a recording)', async () => {
    fs.writeFileSync(path.join(outputDir, 'demo.raw.mp4'), 'raw');
    const exitSpy = exits(1);

    await expect(run(scriptPath)).rejects.toThrow('process.exit:1');

    // Proves the preflight shares 061's collector instead of re-implementing it.
    expect(errors[0]).toContain('✗ No recording to review in');
    expect(opened).toEqual([]);
    exitSpy.mockRestore();
  });

  it('a video with no sidecar → opens, and says positions are estimates', async () => {
    writeVideo();

    await run(scriptPath);

    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#review$/);
    expect(logs).toContain('▸ Looking in: ' + outputDir);
    expect(logs.some((l) => l.startsWith('! Timing: estimates only'))).toBe(true);
  });

  it('a sidecar matching the script → opens with the exact-timing line', async () => {
    writeVideo();
    writeSidecar(sha256(SCRIPT_CONTENT));

    await run(scriptPath);

    expect(opened).toHaveLength(1);
    expect(logs).toContain('▸ Timing: exact (timeline.json)');
  });

  it('a sidecar for an older script → warns but STILL opens', async () => {
    writeVideo();
    writeSidecar(sha256('an older script'));

    await run(scriptPath);

    expect(opened).toHaveLength(1);
    expect(logs.some((l) => l.startsWith('! Timing: the script changed'))).toBe(true);
  });

  it('a bad --port is refused with the editor’s exact message', async () => {
    writeVideo();
    const exitSpy = exits(1);

    await expect(run(scriptPath, { port: '99999' })).rejects.toThrow('process.exit:1');

    expect(errors[0]).toBe('✗ --port must be an integer between 0 and 65535 (got "99999")');
    expect(opened).toEqual([]);
    exitSpy.mockRestore();
  });

  it('resolvePortOption is the shared validator for both browser commands', () => {
    expect(resolvePortOption(undefined)).toBe(9345);
    expect(resolvePortOption('0')).toBe(0);
    expect(resolvePortOption('1234')).toBe(1234);
    expect(() => resolvePortOption('99999')).toThrow(
      '--port must be an integer between 0 and 65535',
    );
    expect(() => resolvePortOption('abc')).toThrow('--port must be an integer');
  });
});
