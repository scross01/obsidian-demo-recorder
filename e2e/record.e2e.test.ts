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
