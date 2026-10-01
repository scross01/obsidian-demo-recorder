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
  const manifestPath = path.join(outputDir, 'manifest.json');

  let manifest: Manifest;
  try {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8')) as Manifest;
  } catch {
    console.error(`❌ No manifest found in ${outputDir} — run the script first`);
    process.exit(1);
  }
  if (!manifest || !Array.isArray(manifest.stills)) {
    console.error(`❌ No manifest found in ${outputDir} — run the script first`);
    process.exit(1);
  }

  // Script-hash comparison is informational only (Design decision 4): the
  // per-still hashes are the contract, a changed script just explains WHY the
  // assets may no longer match what the script would produce today.
  try {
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
  for (const still of manifest.stills as ManifestStill[]) {
    const label = still.id ?? still.name ?? still.file ?? '<unknown>';
    const file = still.file ?? '';
    const filePath = path.join(outputDir, file);
    if (!file || !fs.existsSync(filePath)) {
      console.log(`❌ MISSING ${label} (${file})`);
      missing++;
      continue;
    }
    const actual = await sha256File(filePath);
    if (still.sha256 && actual === still.sha256) {
      console.log(`✅ FRESH ${label} (${file})`);
      fresh++;
    } else {
      console.log(`⚠️  STALE ${label} (${file})`);
      stale++;
    }
  }

  console.log(`${fresh} fresh, ${stale} stale, ${missing} missing`);
  if (stale > 0 || missing > 0) process.exit(1);
}
