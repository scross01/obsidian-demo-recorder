import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
import { VideoScript } from '../types.js';

export function loadScript(scriptPath: string): VideoScript {
  const resolvedPath = path.resolve(scriptPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Script not found: ${resolvedPath}`);
  }

  const json = execFileSync(process.execPath, [
    '--import', 'tsx',
    '-e', `import('${pathToFileURL(resolvedPath).href}').then(m => process.stdout.write(JSON.stringify(m.default)))`,
  ], {
    encoding: 'utf8',
    timeout: 30_000,
    cwd: process.cwd(),
  });

  return JSON.parse(json);
}
