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
    console.error(`❌ Script failed to load: ${err.message}`);
    process.exit(1);
  }

  const outputDir = resolveOutputDir(opts.outputDir, resolvedPath);

  let entries: StillStatusEntry[];
  try {
    entries = await verifyManifest(outputDir);
  } catch (err: any) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }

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
      console.log('⚠️ script changed since manifest was written');
    }
  } catch {
    // The script existed a moment ago (loadScript read it) — nothing to check.
  }

  let fresh = 0;
  let stale = 0;
  let missing = 0;
  for (const entry of entries) {
    if (entry.status === 'missing') {
      console.log(`❌ MISSING ${entry.label} (${entry.file})`);
      missing++;
    } else if (entry.status === 'stale') {
      console.log(`⚠️  STALE ${entry.label} (${entry.file})`);
      stale++;
    } else {
      console.log(`✅ FRESH ${entry.label} (${entry.file})`);
      fresh++;
    }
  }

  console.log(`${fresh} fresh, ${stale} stale, ${missing} missing`);
  if (stale > 0 || missing > 0) process.exit(1);
}
