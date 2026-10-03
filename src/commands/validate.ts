import path from 'path';
import { loadScript } from './load-script.js';

export async function run(scriptPath: string): Promise<void> {
  try {
    const script = loadScript(path.resolve(scriptPath));
    if (!script.id) throw new Error('Missing script id');
    if (!script.scenes?.length) throw new Error('No scenes defined');
    console.log(`✓ Script valid: ${script.title} (${script.scenes.length} scenes)`);
  } catch (err: any) {
    console.error(`✗ Validation failed: ${err.message}`);
    process.exit(1);
  }
}
