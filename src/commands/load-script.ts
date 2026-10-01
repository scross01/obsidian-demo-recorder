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

// The tool's package root (where its package.json lives). Walk up from this
// file so both layouts work: bundled (`dist/cli.js` → root) and source
// (vitest / `npm run dev` → `src/commands/` → root). A fixed ".." count only
// matched the bundled layout and broke bare-specifier scripts when running
// from source (OBS-6).
// Exported for the editor server (plan 034): it resolves the record CLI the
// same way — bundled (`dist/cli.js`) vs source (`npm run dev`).
export function findToolRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return startDir;
}
const toolRoot = findToolRoot(path.dirname(fileURLToPath(import.meta.url)));
// Prefer the built entry; fall back to source (the subprocess always runs
// under tsx, so .ts loads fine — this is what makes `npm run dev` work).
const toolEntry = fs.existsSync(path.join(toolRoot, 'dist', 'index.js'))
  ? pathToFileURL(path.join(toolRoot, 'dist', 'index.js')).href
  : pathToFileURL(path.join(toolRoot, 'src', 'index.ts')).href;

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
    `    return { url: ${JSON.stringify(toolEntry)}, shortCircuit: true };`,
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
    `        return { url: ${JSON.stringify(toolEntry)}, shortCircuit: true };`,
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
        maxBuffer: 10 * 1024 * 1024,
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_PATH: tmpDir,
        },
      },
    );

    // load-script coverage: plan 007
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      throw new Error(
        `Script did not produce valid JSON: ${(e as Error).message}\n` +
          `  Script: ${resolvedPath}\n` +
          `  Hint: console.log() in a script pollutes the output channel — use the logger or remove debug prints.`,
      );
    }

    const candidate = parsed as { title?: unknown; scenes?: unknown } | null;
    const validShape =
      !!candidate &&
      typeof candidate === 'object' &&
      typeof candidate.title === 'string' &&
      Array.isArray(candidate.scenes) &&
      candidate.scenes.every(
        (sc: unknown) =>
          !!sc && typeof sc === 'object' && Array.isArray((sc as { actions?: unknown }).actions),
      );
    if (!validShape) {
      throw new Error(
        `Script did not evaluate to a VideoScript (got ${describeValue(parsed)}): ${resolvedPath}\n` +
          `  Expected: export default defineScript({ title, scenes: [{ id, name, actions }] })`,
      );
    }

    return parsed as VideoScript;
  } finally {
    cleanup();
  }
}

/** Tiny value describer for validation errors — no deps. */
function describeValue(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  const t = typeof v;
  if (t !== 'object') return `${t} (${String(v)})`;
  const ctor = (v as object).constructor?.name;
  return ctor && ctor !== 'Object' ? `object (${ctor})` : 'object';
}
