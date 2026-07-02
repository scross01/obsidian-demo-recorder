import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { VideoScript } from '../types.js';

const require = createRequire(import.meta.url);

// Resolve tsx to its absolute path so the subprocess can find it
// regardless of the caller's working directory.
const tsxPath = require.resolve('tsx');

// The tool's own root directory (where its package.json lives).
// From dist/commands/load-script.js go up two levels.
const toolRoot = path.resolve(fileURLToPath(import.meta.url), '..', '..');
const toolDistIndex = pathToFileURL(path.join(toolRoot, 'dist', 'index.js')).href;

/**
 * Ensure the tool is importable as `obsidian-demo-recorder` from any cwd.
 *
 * tsx uses two resolution strategies depending on the host project:
 *   - With tsconfig.json: ESM resolution → module.register() hooks apply
 *   - Without tsconfig.json: CJS require() → NODE_PATH applies
 *
 * We handle both by:
 *   1. Writing a temp register.mjs that installs an ESM resolve hook
 *      to intercept the bare specifier before tsx sees it.
 *   2. Creating a symlink so NODE_PATH can find the package for CJS.
 */
function setupModuleResolution(): { tmpDir: string; cleanup: () => void } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-'));

  // --- ESM path: resolver hook via module.registerHooks() (Node ≥ 26)
  // Falls back to module.register() for Node 22-25 compatibility.
  const resolverUrl = pathToFileURL(path.join(tmpDir, 'resolver.mjs')).href;
  const resolverCode = [
    'export function resolve(specifier, context, nextResolve) {',
    `  if (specifier === 'obsidian-demo-recorder') {`,
    `    return { url: ${JSON.stringify(toolDistIndex)}, shortCircuit: true };`,
    '  }',
    '  return nextResolve(specifier, context);',
    '}',
  ].join('\n');
  fs.writeFileSync(path.join(tmpDir, 'resolver.mjs'), resolverCode);

  const registerCode = [
    'try {',
    '  const { registerHooks } = await import("node:module");',
    '  registerHooks({',
    '    resolve(specifier, context, nextResolve) {',
    `      if (specifier === 'obsidian-demo-recorder') {`,
    `        return { url: ${JSON.stringify(toolDistIndex)}, shortCircuit: true };`,
    '      }',
    '      return nextResolve(specifier, context);',
    '    }',
    '  });',
    '} catch {',
    `  const { register } = await import("node:module");`,
    `  register(${JSON.stringify(resolverUrl)}, import.meta.url);`,
    '}',
  ].join('\n');
  fs.writeFileSync(path.join(tmpDir, 'register.mjs'), registerCode);

  // --- CJS path: symlink for NODE_PATH ---
  try {
    fs.symlinkSync(toolRoot, path.join(tmpDir, 'obsidian-demo-recorder'));
  } catch {
    // If symlink fails (e.g. Windows without elevation), skip —
    // the tool may already be resolvable via npm link or npx.
  }

  return {
    tmpDir,
    cleanup: () => {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // best-effort cleanup
      }
    },
  };
}

export function loadScript(scriptPath: string): VideoScript {
  const resolvedPath = path.resolve(scriptPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Script not found: ${resolvedPath}`);
  }

  const { tmpDir, cleanup } = setupModuleResolution();

  try {
    // --import tsx: loads tsx loader (parent hook)
    // --import register.mjs: installs our resolver as child hook (called first)
    // NODE_PATH: CJS fallback when no tsconfig exists
    const json = execFileSync(
      process.execPath,
      [
        '--import',
        tsxPath,
        '--import',
        path.join(tmpDir, 'register.mjs'),
        '-e',
        `import(${JSON.stringify(pathToFileURL(resolvedPath).href)}).then(m => { let v = m.default; if (v && typeof v === 'object' && 'default' in v && !('scenes' in v)) v = v.default; process.stdout.write(JSON.stringify(v)); })`,
      ],
      {
        encoding: 'utf8',
        timeout: 30_000,
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_PATH: tmpDir,
        },
      },
    );

    return JSON.parse(json);
  } finally {
    cleanup();
  }
}
