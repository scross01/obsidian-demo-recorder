// TEST-05: opt-in real-Obsidian recording E2E.
//
// Not collected by the default `npm test` (vitest.config.ts only includes
// tests/**). Run with:
//
//   ODR_E2E=1 npm run test:e2e
//
// Requires: Obsidian installed, ffmpeg on PATH, and a fresh build
// (`npm run build` — the bin spawns dist/cli.js). Uses CDP port 9344
// (non-default) so it never reaps a developer's real debugging session.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const enabled = process.env.ODR_E2E === '1';
const CDP_PORT = '9344';

function obsidianPresent(): boolean {
  if (process.platform === 'darwin') {
    return fs.existsSync('/Applications/Obsidian.app/Contents/MacOS/Obsidian');
  }
  return !!process.env.OBSIDIAN_PATH;
}

describe.skipIf(!enabled)('e2e: record a real Obsidian session', () => {
  let tmp: string;
  let scriptPath: string;
  let outDir: string;

  beforeAll(() => {
    // Fail early and friendly rather than after a 60s CDP timeout.
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    if (!obsidianPresent()) {
      throw new Error('E2E prerequisites missing: Obsidian not found');
    }
    if (!fs.existsSync(path.resolve('dist/cli.js'))) {
      throw new Error('E2E prerequisites missing: dist/ not built — run `npm run build` first');
    }

    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-e2e-'));
    outDir = path.join(tmp, 'out');
    scriptPath = path.join(tmp, 'e2e-record.ts');
    fs.writeFileSync(
      scriptPath,
      `import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'e2e-record',
  title: 'E2E Record',
  format: 'mp4',
  width: 640,
  height: 400,
  fps: 15,
  titleCard: { text: 'E2E', duration: 1 },
  scenes: [
    {
      id: 's1',
      name: 'open untitled',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
      ],
    },
  ],
});
`,
    );
  });

  afterAll(() => {
    // Best-effort: reap anything left on the test CDP port (killObsidianOnCDP
    // inside record should already have handled it).
    try {
      const pid = execSync(`lsof -ti tcp:${CDP_PORT} -sTCP:LISTEN`, {
        encoding: 'utf8',
      }).trim();
      if (pid) process.kill(Number(pid), 'SIGKILL');
    } catch {
      /* nothing listening — fine */
    }
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('records a minimal script end-to-end (bin spawn, exit 0, playable mp4)', () => {
    const bin = path.resolve('bin/obsidian-demo-recorder');
    const result = execFileSync(
      process.execPath,
      [
        bin,
        'record',
        scriptPath,
        '--width',
        '640',
        '--height',
        '400',
        '--fps',
        '15',
        '--no-cache',
        '--cdp-port',
        CDP_PORT,
        '--output-dir',
        outDir,
      ],
      { encoding: 'utf8', timeout: 240_000 },
    );

    expect(result).toContain('Recording complete');

    const mp4 = path.join(outDir, 'e2e-record.mp4');
    expect(fs.existsSync(mp4)).toBe(true);
    // Floor catches empty/truncated output. A ~4s mostly-static 640×400
    // crf23 encode is ~17KB (measured), so the plan's 50KB estimate was
    // sized for a bigger recording — 10KB is the honest non-trivial floor.
    expect(fs.statSync(mp4).size).toBeGreaterThan(10_000);

    // Loose duration probe: ffmpeg -i prints Duration: HH:MM:SS.xx on stderr
    let stderr = '';
    try {
      execFileSync('ffmpeg', ['-i', mp4], { encoding: 'utf8' });
    } catch (e) {
      stderr = (e as { stderr?: string }).stderr ?? '';
    }
    const m = stderr.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
    expect(m).not.toBeNull();
    const seconds = Number(m![1]) * 3600 + Number(m![2]) * 60 + Number(m![3]);
    expect(seconds).toBeGreaterThanOrEqual(2);
  });
});

// ── Plan 031: real-Obsidian stills verification (the risk gate) ────────────

/** Real pixel width from a PNG's IHDR chunk (big-endian uint32 at byte 16). */
function pngWidth(file: string): number {
  const buf = fs.readFileSync(file);
  expect(buf.length).toBeGreaterThan(24);
  expect(buf.readUInt32BE(12)).toBe(0x49484452); // 'IHDR'
  return buf.readUInt32BE(16);
}

describe.skipIf(!enabled)('e2e: stills capture upgrade (plan 031)', () => {
  let tmp: string;
  let scriptPath: string;
  let outDir: string;

  beforeAll(() => {
    if (!obsidianPresent()) {
      throw new Error('E2E prerequisites missing: Obsidian not found');
    }
    if (!fs.existsSync(path.resolve('dist/cli.js'))) {
      throw new Error('E2E prerequisites missing: dist/ not built — run `npm run build` first');
    }

    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-e2e-stills-'));
    outDir = path.join(tmp, 'out');
    scriptPath = path.join(tmp, 'e2e-stills.ts');
    fs.writeFileSync(
      scriptPath,
      `import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'e2e-stills',
  title: 'E2E Stills',
  format: 'mp4',
  width: 640,
  height: 400,
  fps: 15,
  stills: { mode: 'only', scale: 2 },
  setup: {
    vault: {
      files: [{ path: 'Untitled.md', content: '# Hello E2E\\n\\nSome seeded content.\\n' }],
    },
  },
  scenes: [
    {
      id: 'caps',
      name: 'captures',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'screenshot', name: 'full', id: 'e2e-full' },
        {
          type: 'screenshot',
          name: 'editor',
          id: 'e2e-editor',
          selector: '.cm-editor',
          padding: 8,
        },
      ],
    },
  ],
});
`,
    );
  });

  afterAll(() => {
    try {
      const pid = execSync(`lsof -ti tcp:${CDP_PORT} -sTCP:LISTEN`, {
        encoding: 'utf8',
      }).trim();
      if (pid) process.kill(Number(pid), 'SIGKILL');
    } catch {
      /* nothing listening — fine */
    }
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('captures a full still and a clipped still at 2× (or falls back loudly)', () => {
    const bin = path.resolve('bin/obsidian-demo-recorder');
    const result = execFileSync(
      process.execPath,
      [
        bin,
        'record',
        scriptPath,
        '--width',
        '640',
        '--height',
        '400',
        '--no-cache',
        '--cdp-port',
        CDP_PORT,
        '--output-dir',
        outDir,
      ],
      { encoding: 'utf8', timeout: 240_000 },
    );

    const fullPng = path.join(outDir, 'e2e-full.png');
    const editorPng = path.join(outDir, 'e2e-editor.png');
    expect(fs.existsSync(fullPng)).toBe(true);
    expect(fs.existsSync(editorPng)).toBe(true);

    const fullWidth = pngWidth(fullPng);
    const editorWidth = pngWidth(editorPng);

    if (result.includes('⚠️ 2× density unavailable on this build — falling back to 1×')) {
      // R5.3 fallback path: the build refused the override — 1× is the honest
      // outcome and the loud warning IS the pass condition.
      expect(fullWidth).toBe(640);
      expect(editorWidth).toBeLessThanOrEqual(640);
      console.log('e2e stills: density fallback observed (1×)');
    } else {
      // Override honored: full viewport is exactly 640×2 (tolerance 0).
      expect(fullWidth).toBe(1280);
      // The clipped still: element bounds are only known at capture time, so
      // assert the 2× invariants — an even pixel width, inside the viewport,
      // and strictly a crop (smaller than the full still's width).
      expect(editorWidth % 2).toBe(0);
      expect(editorWidth).toBeGreaterThan(16);
      expect(editorWidth).toBeLessThanOrEqual(1280);
      expect(editorWidth).toBeLessThanOrEqual(fullWidth);
      console.log(`e2e stills: full=${fullWidth}px clipped=${editorWidth}px at 2×`);
    }

    // Plan 032: the run must leave a parseable manifest describing the stills —
    // id → file → content hash, the machine-readable contract consumers build
    // staleness checks on.
    const manifestPath = path.join(outDir, 'manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.odrVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.script.id).toBe('e2e-stills');
    expect(manifest.script.file).toBe('e2e-stills.ts');
    expect(manifest.script.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.stills).toHaveLength(2);
    const byId = new Map<string, { file: string; format: string; sha256: string }>(
      (manifest.stills as Array<{ id: string; file: string; format: string; sha256: string }>).map(
        (s) => [s.id, s],
      ),
    );
    for (const id of ['e2e-full', 'e2e-editor']) {
      const still = byId.get(id);
      expect(still).toBeDefined();
      expect(still!.file).toBe(`${id}.png`);
      expect(still!.format).toBe('png');
      expect(still!.sha256).toMatch(/^[0-9a-f]{64}$/);
      // The recorded hash must equal a locally computed hash of the file bytes.
      const actual = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(outDir, still!.file)))
        .digest('hex');
      expect(still!.sha256).toBe(actual);
    }
    console.log(`e2e manifest: ${manifest.stills.length} stills verified against local hashes`);
  });
});
