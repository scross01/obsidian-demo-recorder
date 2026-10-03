import fs from 'fs';
import { execFileSync, execSync } from 'child_process';
import { createRequire } from 'module';
import { printBrandHeader } from '../brand.js';
const require = createRequire(import.meta.url);

function hasFlatpakObsidian(): boolean {
  try {
    execSync('flatpak info md.obsidian.Obsidian', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function getObsidianVersion(binPath: string): string {
  try {
    const out = execFileSync(binPath, ['--version'], { encoding: 'utf8', timeout: 5000 }).trim();
    return out.split('\n').pop()?.trim() ?? '';
  } catch {
    return '';
  }
}

function getFlatpakObsidianVersion(): string {
  try {
    const out = execSync('flatpak info md.obsidian.Obsidian', { encoding: 'utf8' });
    const m = out.match(/Version:\s*(.+)/);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

function findObsidian(): { path: string; flatpak: boolean } | null {
  if (process.env.OBSIDIAN_PATH && fs.existsSync(process.env.OBSIDIAN_PATH)) {
    return { path: process.env.OBSIDIAN_PATH, flatpak: false };
  }
  if (process.platform === 'darwin') {
    const p = '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
    if (fs.existsSync(p)) return { path: p, flatpak: false };
  }
  if (process.platform === 'linux') {
    if (hasFlatpakObsidian()) return { path: 'flatpak run md.obsidian.Obsidian', flatpak: true };
    try {
      const which = execSync('which obsidian', { encoding: 'utf8' }).trim();
      if (which) return { path: which, flatpak: false };
    } catch {
      /* no-op */
    }
  }
  return null;
}

// ── Exported detection helpers (plan 034): the editor server's /api/summary
// reuses them for its doctor-lite report. doctor's printed output is unchanged.

export { findObsidian };

/** First line of `ffmpeg -version` with the copyright suffix stripped, or null. */
export function findFfmpegVersion(): string | null {
  try {
    const raw = execFileSync('ffmpeg', ['-version'], { encoding: 'utf8' }).split('\n')[0];
    return raw.replace(/ copyright.*$/i, '').trim();
  } catch {
    return null;
  }
}

export async function run(): Promise<void> {
  printBrandHeader();
  console.log('▸ Checking prerequisites...\n');

  console.log(`✓ Node.js ${process.version}`);

  const obsidian = findObsidian();
  if (obsidian) {
    if (obsidian.flatpak) {
      const version = getFlatpakObsidianVersion();
      console.log(`✓ Obsidian ${version}: ${obsidian.path}`);
    } else {
      const version = getObsidianVersion(obsidian.path);
      console.log(`✓ Obsidian ${version}: ${obsidian.path}`);
    }
  } else {
    console.log('✗ Obsidian not found. Set OBSIDIAN_PATH or install Obsidian.');
  }

  try {
    const version = findFfmpegVersion();
    if (version === null) throw new Error('not found');
    console.log(`✓ ${version} (video only — not required for --stills)`);
  } catch {
    console.log(
      '✗ ffmpeg not found. Install ffmpeg via your system package manager. (video only — not required for --stills)',
    );
  }

  try {
    const version = require('playwright/package.json').version;
    console.log(`✓ Playwright ${version}`);
  } catch {
    console.log('✗ Playwright not installed. Run: npm install');
  }

  if (process.platform === 'linux') {
    try {
      execSync('which lsof', { stdio: 'ignore' });
      console.log('✓ lsof');
    } catch {
      console.log('✗ lsof not found. Install via your system package manager.');
    }
  }

  console.log('\nDone.');
}
