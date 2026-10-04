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
//
// ── CONTENT ASSERTIONS (added 2026-10-04) ─────────────────────────────────────
//
// The checks above all assert SHAPE: a file exists, has the declared size and
// fps, runs about as long as its own actions predict, and announced one header
// per scene. Every one of them passed while demo 02's scene 3 clicked a link in
// the note body while narrating "follow a link" from the backlinks panel it had
// just highlighted — a recording that is perfectly valid and says the wrong
// thing. That is the gap these close, as far as pixels without a vision model
// allow.
//
// Two signals, measured rather than guessed:
//
//   contrast    — max-min luminance of a 128x128 greyscale reduction. Catches a
//                 solid/blank frame ("it recorded nothing"). NOT a content check:
//                 a frame showing only Obsidian's chrome still has high contrast.
//
//   progression — fraction of pixels differing between consecutive scene-end
//                 stills. Catches a scene cut where nothing moved, which reads
//                 as a stall in the video even though every scene ran.
//
// MEASURED 2026-10-04 across all four demos, light and dark, 12 scene stills:
//
//   contrast      0.635 – 0.757   → floor 0.20 (3x under the lowest observed,
//                                    20x above a solid frame's 0.0)
//   progression   3.34% – 34.00%  → floor 1.0%  (3.3x under the lowest observed
//                                    real value, 50x above the 0.02% that
//                                    exposed the demo-03 defect below)
//
// The first run of these assertions FAILED on 03-weekly-review: its scenes 2
// ("Toggle to reading mode") and 3 ("Open the command palette") ended on
// frames identical except for the cursor — 0.02% of pixels apart. The palette
// scene opened the palette, typed "theme", then pressed Escape, so it landed
// back on exactly the frame the previous scene had finished on. Real defect,
// found by the check rather than by watching the video; fixed by leaving the
// palette open and closing it at the start of the next scene.
//
// WHAT THIS STILL CANNOT DO, stated plainly so nobody assumes otherwise:
//
// It cannot tell you the recording is CORRECT, only that it is not blank and
// not frozen. A demo that renders the wrong note, in the right order, at the
// right length passes every assertion here. For "did the story land", the only
// cheap check is for the demo to assert its own end state in-script — a
// `wait-for` that fails loudly and takes the run's exit code with it. Demo 02
// does this after following its backlink. That pattern, not this file, is what
// catches "right shape, wrong story".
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
/** Minimum max-min luminance for a frame to count as "not blank". See header. */
const MIN_CONTRAST = 0.2;
/** Minimum fraction of pixels that must change between scene-end frames. */
const MIN_PROGRESSION = 0.01;
/** Per-pixel delta counted as "different" (0-255). */
const PIXEL_EPSILON = 8;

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

/**
 * A frame reduced to 128×128 greyscale, as raw bytes.
 *
 * Small on purpose: this is a "is anything on screen" and "did anything change"
 * probe, not an image comparison, and 16 KB per frame keeps the whole suite in
 * memory trivially. The reduction also makes it cheap to compute.
 */
function frameSignature(file: string): Buffer {
  return execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      'scale=128:128,format=gray',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'gray',
      '-',
    ],
    { maxBuffer: 1 << 22 },
  );
}

/** max-min luminance, normalised to 0..1. 0 means a solid frame. */
function contrast(sig: Buffer): number {
  let min = 255;
  let max = 0;
  for (const v of sig) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return (max - min) / 255;
}

/** Fraction of pixels differing by more than PIXEL_EPSILON, as 0..1. */
function progression(a: Buffer, b: Buffer): number {
  let differing = 0;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > PIXEL_EPSILON) differing++;
  }
  return differing / a.length;
}

/** Per-scene stills the recorder wrote with --screenshots, in capture order. */
function sceneStills(outDir: string): string[] {
  return fs
    .readdirSync(outDir)
    .filter((f) => /^\d+-scene-.*\.png$/.test(f))
    .sort();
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
      // nothing. --screenshots is load-bearing for the same reason: the content
      // assertions below read the per-scene stills, and with the flag off there
      // are none.
      const log = execFileSync(
        process.execPath,
        [
          BIN,
          'record',
          scriptPath,
          '--no-cache',
          '--screenshots',
          '--cdp-port',
          CDP_PORT,
          '--output-dir',
          outDir,
        ],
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

      // 5. CONTENT: the frame at each scene boundary is not blank, and it
      //    changed from the last one. Everything above this line is shape.
      const stills = sceneStills(outDir);
      expect(
        stills.length,
        `${name}: ${stills.length} scene stills for ${script.scenes.length} declared scenes (--screenshots produced no per-scene frames to check)`,
      ).toBe(script.scenes.length);

      const signatures = stills.map((f) => frameSignature(path.join(outDir, f)));
      stills.forEach((file, i) => {
        const c = contrast(signatures[i]);
        expect(
          c,
          `${name}: ${file} is effectively a solid frame (contrast ${c.toFixed(3)} < ${MIN_CONTRAST}) — the scene recorded nothing visible`,
        ).toBeGreaterThanOrEqual(MIN_CONTRAST);
      });

      for (let i = 1; i < signatures.length; i++) {
        const p = progression(signatures[i - 1], signatures[i]);
        expect(
          p,
          `${name}: scenes "${script.scenes[i - 1].id}" and "${script.scenes[i].id}" end on the same frame (${(p * 100).toFixed(2)}% of pixels changed < ${MIN_PROGRESSION * 100}%) — the cut reads as a stall even though every action ran`,
        ).toBeGreaterThanOrEqual(MIN_PROGRESSION);
      }

      // 6. Stills, when the script asks for them, go through the existing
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
