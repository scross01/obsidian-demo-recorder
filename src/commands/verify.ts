import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { loadScript } from './load-script.js';

/**
 * Stills-manifest freshness check (R7.2, plan 032): re-hash every still the
 * manifest records against the current output directory and report
 * FRESH / STALE / MISSING per still. CI-usable — exit 0 only when everything
 * is fresh. The per-still file hashes are the contract; a changed script is
 * reported as a header line but does not alter statuses or the exit code.
 *
 * Plan 062 adds the timing sidecar (`timeline.json`) as a second artifact with
 * the same three words plus a neutral `none` — see verifyTimeline.
 */

interface ManifestStill {
  id?: string | null;
  name?: string;
  file?: string;
  sha256?: string;
}

interface Manifest {
  odrVersion?: string;
  generatedAt?: string;
  script?: { id?: string | null; file?: string; hash?: string };
  stills?: ManifestStill[];
}

/** Same resolution as record.run: --output-dir or `./output/<script-name>`. */
function resolveOutputDir(outputDirOpt: string | undefined, resolvedPath: string): string {
  if (outputDirOpt) return outputDirOpt;
  const scriptName = path.basename(resolvedPath, path.extname(resolvedPath));
  return path.join(process.cwd(), 'output', scriptName);
}

function sha256File(filePath: string): Promise<string> {
  return fs.promises
    .readFile(filePath)
    .then((bytes) => crypto.createHash('sha256').update(bytes).digest('hex'));
}

export type StillStatus = 'fresh' | 'stale' | 'missing';

export interface StillStatusEntry {
  /** Display label: stable id, falling back to name, then file (CLI contract). */
  label: string;
  /** Still file name as recorded in the manifest (may be empty for broken entries). */
  file: string;
  status: StillStatus;
}

/** Thrown by verifyManifest when the output dir has no readable manifest. */
export class ManifestNotFoundError extends Error {}

/** Label + file the CLI prints for the timing sidecar row. */
export const TIMELINE_LABEL = 'timeline';

interface TimelineSidecar {
  script?: { hash?: string };
  video?: { file?: string };
}

/**
 * Timing-sidecar freshness (plan 062). The sidecar is a second artifact with
 * its own lifecycle, and this is the check that keeps it honest.
 *
 * Three states beyond the stills' three, because "no sidecar" is NORMAL —
 * recordings made before plan 061 and every stills-only run have none, and
 * that must never fail a check:
 *
 *   fresh   — the sidecar's script hash matches the script on disk AND the
 *             video it names is present.
 *   stale   — the script changed since the sidecar was written. Unlike a still,
 *             this is NOT informational: a still is a rendering (the bytes on
 *             disk are still what the script produced), while the sidecar is a
 *             claim about what the script DID, and a changed script makes the
 *             claim false.
 *   missing — the sidecar names a video that is not in the output dir.
 *   none    — no timeline.json here. Reported, never a failure.
 */
export async function verifyTimeline(
  outputDir: string,
  opts: { scriptPath: string },
): Promise<StillStatusEntry | { label: string; file: string; status: 'none' }> {
  const none = { label: TIMELINE_LABEL, file: '', status: 'none' as const };
  let sidecar: TimelineSidecar;
  try {
    sidecar = JSON.parse(
      await fs.promises.readFile(path.join(outputDir, 'timeline.json'), 'utf8'),
    ) as TimelineSidecar;
  } catch {
    // Absent AND unparseable are the same verdict: there is nothing here to
    // check. Throwing would fail every pre-061 recording and every --stills
    // run, which is exactly the regression this state exists to avoid.
    return none;
  }

  const videoFile = sidecar.video?.file ?? '';
  if (videoFile && !fs.existsSync(path.join(outputDir, videoFile))) {
    return { label: TIMELINE_LABEL, file: videoFile, status: 'missing' };
  }
  if (sidecar.script?.hash) {
    const current = await sha256File(opts.scriptPath).catch(() => null);
    if (current !== null && current !== sidecar.script.hash) {
      return { label: TIMELINE_LABEL, file: videoFile, status: 'stale' };
    }
  }
  // A sidecar with neither a video name nor a script hash is malformed, but it
  // was written by this tool and there is no evidence against it — report it
  // fresh rather than inventing a fourth failure state.
  return { label: TIMELINE_LABEL, file: videoFile, status: 'fresh' };
}

/**
 * Per-still freshness statuses for one output directory (plan 034, Design
 * decision 6): the hash-compare logic the `verify` CLI prints, exposed for
 * the editor server's review tab. The CLI's printed output is unchanged —
 * run() renders these same statuses line by line.
 */
export async function verifyManifest(outputDir: string): Promise<StillStatusEntry[]> {
  const manifestPath = path.join(outputDir, 'manifest.json');

  let manifest: Manifest;
  try {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8')) as Manifest;
  } catch {
    throw new ManifestNotFoundError(`No manifest found in ${outputDir} — run the script first`);
  }
  if (!manifest || !Array.isArray(manifest.stills)) {
    throw new ManifestNotFoundError(`No manifest found in ${outputDir} — run the script first`);
  }

  const entries: StillStatusEntry[] = [];
  for (const still of manifest.stills as ManifestStill[]) {
    const label = still.id ?? still.name ?? still.file ?? '<unknown>';
    const file = still.file ?? '';
    const filePath = path.join(outputDir, file);
    if (!file || !fs.existsSync(filePath)) {
      entries.push({ label, file, status: 'missing' });
      continue;
    }
    const actual = await sha256File(filePath);
    if (still.sha256 && actual === still.sha256) {
      entries.push({ label, file, status: 'fresh' });
    } else {
      entries.push({ label, file, status: 'stale' });
    }
  }
  return entries;
}

export async function run(scriptPath: string, opts: { outputDir?: string }): Promise<void> {
  const resolvedPath = path.resolve(scriptPath);
  try {
    // Same loader as validate — TypeScript compilation errors surface here.
    loadScript(resolvedPath);
  } catch (err: any) {
    console.error(`✗ Script failed to load: ${err.message}`);
    process.exit(1);
  }

  const outputDir = resolveOutputDir(opts.outputDir, resolvedPath);

  let entries: StillStatusEntry[] = [];
  let manifestMissing = false;
  try {
    entries = await verifyManifest(outputDir);
  } catch (err: any) {
    // Reported, NOT fatal here: a plain video recording has no manifest.json
    // (it is written only when the run captured stills), so exiting now would
    // skip the timing sidecar below for exactly the directories most likely to
    // have one. The exit code still ends up 1 via manifestMissing.
    console.error(`✗ ${err.message}`);
    manifestMissing = true;
  }

  // Checked independently of the manifest, and after it — see above.
  const timeline = await verifyTimeline(outputDir, { scriptPath: resolvedPath });

  // Script-hash comparison is informational only (Design decision 4): the
  // per-still hashes are the contract, a changed script just explains WHY the
  // assets may no longer match what the script would produce today.
  try {
    const manifest = JSON.parse(
      await fs.promises.readFile(path.join(outputDir, 'manifest.json'), 'utf8'),
    ) as Manifest;
    const currentHash = crypto
      .createHash('sha256')
      .update(await fs.promises.readFile(resolvedPath, 'utf8'))
      .digest('hex');
    if (manifest.script?.hash && manifest.script.hash !== currentHash) {
      console.log('! script changed since manifest was written');
    }
  } catch {
    // The script existed a moment ago (loadScript read it) — nothing to check.
  }

  let fresh = 0;
  let stale = 0;
  let missing = 0;
  for (const entry of entries) {
    if (entry.status === 'missing') {
      console.log(`✗ MISSING ${entry.label} (${entry.file})`);
      missing++;
    } else if (entry.status === 'stale') {
      console.log(`! STALE ${entry.label} (${entry.file})`);
      stale++;
    } else {
      console.log(`✓ FRESH ${entry.label} (${entry.file})`);
      fresh++;
    }
  }

  if (timeline.status === 'none') {
    // Neutral: pre-061 recordings and --stills runs land here, and must keep
    // passing. The stills summary above is left byte-identical.
    console.log(
      `— no timing sidecar (${path.basename(outputDir)}/timeline.json) — the editor will map estimated positions`,
    );
  } else if (timeline.status === 'missing') {
    console.log(`✗ MISSING ${timeline.label} (${timeline.file}) — the sidecar’s video is gone`);
    missing++;
  } else if (timeline.status === 'stale') {
    console.log(
      `! STALE ${timeline.label} (${timeline.file}) — the script changed since it was written`,
    );
    stale++;
  } else {
    console.log(`✓ FRESH ${timeline.label} (${timeline.file})`);
    fresh++;
  }

  console.log(`${fresh} fresh, ${stale} stale, ${missing} missing`);
  if (stale > 0 || missing > 0 || manifestMissing) process.exit(1);
}
