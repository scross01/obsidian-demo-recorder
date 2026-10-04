// PLAN 060: record the showcase set and assert its output shape.
//
// WHY THIS EXISTS
//
// Every defect found during the 2026-10-03 review was found the same expensive
// way: someone recorded a demo and watched it. `npm test` runs in node with
// mocked Playwright pages, so it proves code paths execute — never that a
// recording says the right thing. The 2026-10-03 round is the evidence:
//
//   plan 058 — declared 1280x800, produced 1024x640   → caught by shape assertion
//   plan 050 — nonexistent command id                 → caught only as "exit != 0"
//   plan 052 — hidden-duplicate click timeout          → caught only as "exit != 0"
//   plan 056 — ribbon hidden                          → NOT caught (valid, wrong look)
//   plan 057 — right-click records nothing            → NOT caught (valid, no content)
//
// WHAT IT CANNOT DO, stated plainly so nobody assumes otherwise:
//
// It catches "the recording failed or has the wrong shape". It does NOT catch
// "the recording says the wrong thing" — a hidden ribbon, a missing context
// menu, a demoted callout all produce perfectly valid files. Those need a human
// or a vision model. Do not read a green run as "the demos are correct".
//
// WHAT IT ASSERTS, per demo:
//
//   1. exit 0 and "Recording complete"
//   2. the mp4 exists and is above the measured size floor
//   3. ffprobe width/height EQUAL the script's declared width/height   ← plan 058
//   4. ffprobe fps equals the script's declared fps
//   5. duration inside a band derived from the script itself (see bands below)
//   6. one "▶ Scene n/N" log line per declared scene — catches a scene that
//      silently produced nothing
//   7. when the script declares stills: manifest.json present, every file it
//      lists exists, and `odr verify` exits 0 (plan 032's contract, not a
//      re-implementation)
//
// EXPECTATIONS ARE DERIVED FROM THE SCRIPT, never hardcoded: a demo added later
// is checked against what it declares, so adding a scene does not silently
// invalidate a magic number.
//
// Run with:
//
//   npm run verify:showcase
//
// Requires Obsidian installed, ffmpeg AND ffprobe on PATH, and a built dist
// (the bin spawns dist/cli.js). Uses CDP port 9344 so it never reaps a
// developer's real debugging session.
//
// ── MEASURED TOLERANCES ──────────────────────────────────────────────────────
// Three consecutive `--no-cache` recordings per demo, same machine, 2026-10-03.
// Frames and duration both varied run to run, so NOTHING here asserts an exact
// count. The largest observed spread was 1.96% (02-research-capture frames);
// the STOP condition in plan 060 was ±5%, so no demo is near it.
//
//   demo                  declared    frames (3 runs)      frames    duration
//                                            spread             spread
//   01-morning-planning   1024x640    852 845 848          0.83%     0.81%   28.2–28.4s
//   02-research-capture   1024x640    968 984 987          1.96%     1.96%   32.3–32.9s
//   03-weekly-review      1280x800    975 979 977          0.41%     0.40%   32.5–32.6s
//   04-recorder-tour      1024x640    896 897 892          0.56%     0.57%   29.7–29.9s
//
// Size floors are set well under the smallest observed file (448 KB) so they
// catch truncation without flaking on encoder noise.
//
// Duration bands are NOT derived from those measurements — they are derived
// from the SCRIPT, via estimateScriptMs, so they survive a demo changing.
// estimateScriptMs charges every action its full post-action delay and therefore
// runs high: measured/estimated was 0.76 / 0.82 / 0.89 / 0.76 across the four.
// The band [0.55x, 1.05x] of the estimate brackets every measured value with
// margin while still failing a recording that stopped early (a 3s video would be
// 0.08x).
//
// Cost: ~2.5 minutes for all four demos (measured 2026-10-03, ~30s each plus
// launch). Deliberately NOT on the pre-commit or push path — plan 008 keeps the
// push gate fast; this belongs to local pre-release and possibly a nightly job.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { VideoScript } from '../src/types.js';
import { loadScript } from '../src/commands/load-script.js';
import { estimateScriptMs } from '../src/action-duration.js';

const enabled = process.env.ODR_E2E === '1';
const CDP_PORT = '9344';
const SHOWCASE_DIR = path.resolve('examples/showcase');
const BIN = path.resolve('bin/obsidian-demo-recorder');

/** Duration band as multiples of the script's own estimate (see header). */
const DURATION_BAND = { min: 0.55, max: 1.05 };
/** Floor in bytes. Smallest showcase recording measured 448 KB. */
const SIZE_FLOOR = 150_000;

function obsidianPresent(): boolean {
  if (process.platform === 'darwin') {
    return fs.existsSync('/Applications/Obsidian.app/Contents/MacOS/Obsidian');
  }
  return !!process.env.OBSIDIAN_PATH;
}

/** Discover demos from the directory so an added demo is checked, not skipped. */
function discoverDemos(): string[] {
  if (!fs.existsSync(SHOWCASE_DIR)) return [];
  return fs
    .readdirSync(SHOWCASE_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort();
}

/** ffprobe JSON for the first video stream. */
function probe(file: string): { width: number; height: number; fps: number; duration: number } {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,r_frame_rate',
      '-show_entries',
      'format=duration',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(out) as {
    streams: Array<{ width: number; height: number; r_frame_rate: string }>;
    format: { duration: string };
  };
  const [num, den] = parsed.streams[0].r_frame_rate.split('/').map(Number);
  return {
    width: parsed.streams[0].width,
    height: parsed.streams[0].height,
    fps: den ? num / den : num,
    duration: Number(parsed.format.duration),
  };
}

/** Scene headers the runner logged, in order. */
function sceneHeaders(log: string): string[] {
  return log.match(/▶ Scene \d+\/\d+:/g) ?? [];
}

describe.skipIf(!enabled)('e2e: the showcase set records what it declares', () => {
  let tmp: string;
  const demos = discoverDemos();

  beforeAll(() => {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    if (!obsidianPresent()) {
      throw new Error('showcase prerequisites missing: Obsidian not found');
    }
    if (!fs.existsSync(path.resolve('dist/cli.js'))) {
      throw new Error(
        'showcase prerequisites missing: dist/ not built — run `npm run build` first',
      );
    }
    if (demos.length === 0) {
      throw new Error(`no showcase scripts found in ${SHOWCASE_DIR}`);
    }
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-showcase-'));
  });

  afterAll(() => {
    try {
      const pid = execSync(`lsof -ti tcp:${CDP_PORT} -sTCP:LISTEN`, { encoding: 'utf8' }).trim();
      if (pid) process.kill(Number(pid), 'SIGKILL');
    } catch {
      /* nothing listening — fine */
    }
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('found the showcase scripts (a rename would silently empty the suite)', () => {
    expect(demos.length).toBeGreaterThan(0);
    expect(demos).toContain('01-morning-planning.ts');
    expect(demos).toContain('03-weekly-review.ts');
  });

  for (const file of demos) {
    const name = file.replace(/\.ts$/, '');

    it(`${name}: records and matches its declared shape`, () => {
      const scriptPath = path.join(SHOWCASE_DIR, file);
      const script: VideoScript = loadScript(scriptPath);
      const outDir = path.join(tmp, name);
      fs.mkdirSync(outDir, { recursive: true });

      // --no-cache is load-bearing: without it the run is a cache hit and no
      // recording happens, so this suite would report success having verified
      // nothing.
      const log = execFileSync(
        process.execPath,
        [BIN, 'record', scriptPath, '--no-cache', '--cdp-port', CDP_PORT, '--output-dir', outDir],
        { encoding: 'utf8', timeout: 240_000 },
      );

      expect(log, `${name}: recording did not complete`).toContain('Recording complete');

      // 1. The video exists and is not a stub.
      const mp4 = path.join(outDir, `${name}.mp4`);
      expect(fs.existsSync(mp4), `${name}: no mp4 at ${mp4}`).toBe(true);
      const size = fs.statSync(mp4).size;
      expect(size, `${name}: ${size} bytes is below the ${SIZE_FLOOR} floor`).toBeGreaterThan(
        SIZE_FLOOR,
      );

      // 2. Declared resolution must equal produced resolution. This is the
      // plan-058 regression: VideoScript.width/height had no consumer, so a
      // 1280x800 script recorded at the 1024x640 default and nothing errored.
      const got = probe(mp4);
      expect(
        [got.width, got.height],
        `${name}: script declares ${script.width}x${script.height}, produced ${got.width}x${got.height}`,
      ).toEqual([script.width, script.height]);
      expect(got.fps, `${name}: script declares fps ${script.fps}, produced ${got.fps}`).toBe(
        script.fps,
      );

      // 3. Duration inside a band derived from the script, not from a magic number.
      const estimateS = estimateScriptMs(script) / 1000;
      const lo = estimateS * DURATION_BAND.min;
      const hi = estimateS * DURATION_BAND.max;
      expect(
        got.duration,
        `${name}: ${got.duration.toFixed(2)}s outside ${lo.toFixed(1)}–${hi.toFixed(1)}s (estimate ${estimateS.toFixed(1)}s from the script's own actions)`,
      ).toBeGreaterThanOrEqual(lo);
      expect(got.duration).toBeLessThanOrEqual(hi);

      // 4. Every declared scene announced itself — catches a scene that ran no
      //    actions and produced nothing.
      const headers = sceneHeaders(log);
      expect(
        headers.length,
        `${name}: ${headers.length} scene headers for ${script.scenes.length} declared scenes`,
      ).toBe(script.scenes.length);
      expect(log).toContain(`▶ Scene 1/${script.scenes.length}:`);

      // 5. Stills, when the script asks for them, go through the existing
      //    verify contract rather than a second freshness notion (plan 032).
      if (script.stills) {
        const manifestPath = path.join(outDir, 'manifest.json');
        expect(fs.existsSync(manifestPath), `${name}: no manifest.json for a stills run`).toBe(
          true,
        );
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
          stills: Array<{ file: string }>;
        };
        for (const still of manifest.stills) {
          expect(
            fs.existsSync(path.join(outDir, still.file)),
            `${name}: manifest lists ${still.file}, which is not on disk`,
          ).toBe(true);
        }
        expect(() =>
          execFileSync(process.execPath, [BIN, 'verify', scriptPath, '--output-dir', outDir], {
            encoding: 'utf8',
            timeout: 60_000,
          }),
        ).not.toThrow();
      }
    });
  }
});
