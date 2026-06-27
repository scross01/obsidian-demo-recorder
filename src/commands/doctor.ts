import fs from 'fs';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

export async function run(): Promise<void> {
  console.log('🔍 Checking prerequisites...\n');

  console.log(`✅ Node.js ${process.version}`);

  const obsidianPath = process.env.OBSIDIAN_PATH || detectObsidian();
  if (obsidianPath && fs.existsSync(obsidianPath)) {
    console.log(`✅ Obsidian found: ${obsidianPath}`);
  } else {
    console.log('❌ Obsidian not found. Set OBSIDIAN_PATH or install Obsidian.');
  }

  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    console.log('✅ ffmpeg found');
  } catch {
    console.log('❌ ffmpeg not found. Install: brew install ffmpeg');
  }

  try {
    require.resolve('playwright');
    console.log('✅ Playwright installed');
  } catch {
    console.log('❌ Playwright not installed. Run: npm install');
  }

  console.log('\nDone.');
}

function detectObsidian(): string | null {
  if (process.platform === 'darwin') return '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
  if (process.platform === 'linux') return '/usr/bin/obsidian';
  return null;
}
