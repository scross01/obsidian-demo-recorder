import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

// verify loads the script through the real loader; mock it like record.test.ts
// does so fixtures stay plain text files (no tsx subprocess per case).
vi.mock('../src/commands/load-script.js', () => ({
  loadScript: vi.fn(),
}));

const sha256 = (content: string | Buffer) =>
  crypto.createHash('sha256').update(content).digest('hex');

describe('verify command (plan 032)', () => {
  let tmpDir: string;
  let scriptPath: string;
  let outDir: string;
  let runVerify: (opts?: { outputDir?: string }) => Promise<void>;
  let loadScript: ReturnType<typeof vi.fn>;

  /** Script content the manifest's script.hash must match for a fresh pass. */
  const SCRIPT_CONTENT = '// fixture script content v1\n';

  /** Two stills: a.png = 'aaa', b.webp = 'bbb'. */
  const writeManifestFixture = (): void => {
    fs.writeFileSync(path.join(outDir, 'a.png'), 'aaa');
    fs.writeFileSync(path.join(outDir, 'b.webp'), 'bbb');
    fs.writeFileSync(
      path.join(outDir, 'manifest.json'),
      `${JSON.stringify(
        {
          odrVersion: '0.2.0',
          generatedAt: '2026-10-01T12:34:56.789Z',
          script: {
            id: 'fixture',
            file: 'demo.ts',
            hash: sha256(SCRIPT_CONTENT),
          },
          stills: [
            {
              id: 'alpha',
              name: 'alpha shot',
              file: 'a.png',
              format: 'png',
              width: 100,
              height: 50,
              density: 1,
              clipSelector: null,
              sha256: sha256('aaa'),
            },
            {
              id: 'beta',
              name: 'beta shot',
              file: 'b.webp',
              format: 'webp',
              width: 200,
              height: 80,
              density: 2,
              clipSelector: '.panel',
              sha256: sha256('bbb'),
            },
          ],
        },
        null,
        2,
      )}\n`,
    );
  };

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-verify-'));
    scriptPath = path.join(tmpDir, 'demo.ts');
    fs.writeFileSync(scriptPath, SCRIPT_CONTENT);
    outDir = path.join(tmpDir, 'out');
    fs.mkdirSync(outDir, { recursive: true });
    writeManifestFixture();

    const loader = await import('../src/commands/load-script.js');
    loadScript = loader.loadScript as ReturnType<typeof vi.fn>;
    loadScript.mockReturnValue({ id: 'fixture', title: 'Fixture', scenes: [{ name: 's' }] });

    const verify = await import('../src/commands/verify.js');
    runVerify = (opts = {}) => verify.run(scriptPath, opts);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('all fresh → per-still FRESH lines, summary, exit 0', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('✓ FRESH alpha (a.png)');
    expect(lines).toContain('✓ FRESH beta (b.webp)');
    expect(lines).toContain('2 fresh, 0 stale, 0 missing');
    logSpy.mockRestore();
  });

  it('mutated file byte → STALE, exit 1', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    fs.writeFileSync(path.join(outDir, 'a.png'), 'aaX'); // one byte differs

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('! STALE alpha (a.png)');
    expect(lines).toContain('✓ FRESH beta (b.webp)');
    expect(lines).toContain('1 fresh, 1 stale, 0 missing');
    exitSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('deleted file → MISSING, exit 1', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    fs.rmSync(path.join(outDir, 'b.webp'));

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('✗ MISSING beta (b.webp)');
    expect(lines).toContain('1 fresh, 0 stale, 1 missing');
    exitSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('missing manifest → ✗ message + exit 1', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    fs.rmSync(path.join(outDir, 'manifest.json'));

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining(`✗ No manifest found in ${outDir} — run the script first`),
    );
    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('unparseable manifest → ✗ message + exit 1', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    fs.writeFileSync(path.join(outDir, 'manifest.json'), '{ not json');

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗ No manifest found in'));
    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('changed script → header line only; statuses and exit code unaffected', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    fs.writeFileSync(scriptPath, '// fixture script content v2 — changed\n');

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines[0]).toBe('! script changed since manifest was written');
    expect(lines).toContain('✓ FRESH alpha (a.png)');
    expect(lines).toContain('✓ FRESH beta (b.webp)');
    expect(lines).toContain('2 fresh, 0 stale, 0 missing');
    logSpy.mockRestore();
  });

  it('stills with a null id are labeled by name', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
    manifest.stills[0].id = null;
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('✓ FRESH alpha shot (a.png)');
    logSpy.mockRestore();
  });

  // ── Timing sidecar (plan 062) ───────────────────────────────────────
  // `timeline.json` is a second artifact with its own lifecycle. The state
  // that matters most is `none`: every pre-061 recording and every --stills run
  // has no sidecar, and that must keep passing.

  /** Sidecar naming demo.mp4, whose script hash is SCRIPT_CONTENT's. */
  const writeTimelineFixture = (opts: { hash?: string; file?: string } = {}): void => {
    fs.writeFileSync(path.join(outDir, 'demo.mp4'), 'mp4-bytes');
    fs.writeFileSync(
      path.join(outDir, 'timeline.json'),
      `${JSON.stringify(
        {
          odrVersion: '0.2.0',
          generatedAt: '2026-10-04T00:00:00.000Z',
          script: { id: 'fixture', file: 'demo.ts', hash: opts.hash ?? sha256(SCRIPT_CONTENT) },
          video: { file: opts.file ?? 'demo.mp4', captureMs: 4200 },
          markers: [],
        },
        null,
        2,
      )}\n`,
    );
  };

  it('sidecar present and matching → FRESH timeline', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    writeTimelineFixture();

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('✓ FRESH timeline (demo.mp4)');
    // The stills summary line is byte-identical to before.
    expect(lines).toContain('3 fresh, 0 stale, 0 missing');
    logSpy.mockRestore();
  });

  it('no sidecar → reported, and STILL exit 0 (pre-061 recordings must pass)', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    // The default fixture has a manifest and stills but no timeline.json.

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.startsWith('— no timing sidecar'))).toBe(true);
    expect(lines).toContain('2 fresh, 0 stale, 0 missing');
    // Reaching here at all is the assertion: run() would have thrown on exit(1).
    logSpy.mockRestore();
  });

  it('changed script → STALE timeline and exit 1', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    writeTimelineFixture({ hash: sha256('a different script') });
    fs.writeFileSync(scriptPath, '// fixture script content v2 — changed\n');

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    // The stills are still FRESH (they are the bytes the old script produced)
    // — that asymmetry is deliberate, not a bug.
    expect(lines).toContain('✓ FRESH alpha (a.png)');
    expect(lines.some((l) => l.startsWith('! STALE timeline (demo.mp4)'))).toBe(true);
    exitSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('sidecar whose video is gone → MISSING timeline and exit 1', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    writeTimelineFixture();
    fs.rmSync(path.join(outDir, 'demo.mp4'));

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.startsWith('✗ MISSING timeline (demo.mp4)'))).toBe(true);
    exitSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('sidecar present, NO manifest → manifest error AND the timeline verdict', async () => {
    // A plain video recording has no manifest.json. The old run() exited before
    // any further checking; the sidecar must still be reported.
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    writeTimelineFixture();
    fs.rmSync(path.join(outDir, 'manifest.json'));

    await expect(runVerify({ outputDir: outDir })).rejects.toThrow('process.exit:1');

    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗ No manifest found in'));
    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain('✓ FRESH timeline (demo.mp4)');
    exitSpy.mockRestore();
    errSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('unparseable timeline.json is treated as none, exit code unchanged', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    fs.writeFileSync(path.join(outDir, 'timeline.json'), '{ not json');

    await runVerify({ outputDir: outDir });

    const lines = logSpy.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.startsWith('— no timing sidecar'))).toBe(true);
    expect(lines).toContain('2 fresh, 0 stale, 0 missing');
    logSpy.mockRestore();
  });

  it('--output-dir omitted → falls back to ./output/<script-name> next to cwd', async () => {
    // chdir into the fixture so the default resolution lands in tmpDir/output/demo
    const defaultDir = path.join(tmpDir, 'output', 'demo');
    fs.mkdirSync(defaultDir, { recursive: true });
    fs.copyFileSync(path.join(outDir, 'a.png'), path.join(defaultDir, 'a.png'));
    fs.copyFileSync(path.join(outDir, 'b.webp'), path.join(defaultDir, 'b.webp'));
    fs.copyFileSync(path.join(outDir, 'manifest.json'), path.join(defaultDir, 'manifest.json'));
    writeTimelineFixture();
    fs.copyFileSync(path.join(outDir, 'demo.mp4'), path.join(defaultDir, 'demo.mp4'));
    fs.copyFileSync(path.join(outDir, 'timeline.json'), path.join(defaultDir, 'timeline.json'));

    const cwd = process.cwd();
    process.chdir(tmpDir);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await runVerify();
      const lines = logSpy.mock.calls.map((c) => String(c[0]));
      expect(lines).toContain('3 fresh, 0 stale, 0 missing');
      expect(lines).toContain('✓ FRESH timeline (demo.mp4)');
    } finally {
      process.chdir(cwd);
      logSpy.mockRestore();
    }
  });
});
