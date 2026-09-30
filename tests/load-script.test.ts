import { describe, it, expect, afterEach } from 'vitest';
import { fileURLToPath } from 'url';
import { loadScript } from '../src/commands/load-script.js';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

// Each loadScript call spawns a real tsx subprocess (~1–2 s). Keep this file
// small; tests within a file run sequentially by default.
describe('loadScript (TEST-01)', () => {
  afterEach(() => {
    process.exitCode = undefined;
  });

  it('loads a valid script', () => {
    const script = loadScript(fixture('valid-script.ts'));
    expect(script.title).toBe('t');
    expect(script.scenes).toHaveLength(1);
    expect(script.scenes[0].id).toBe('s1');
  });

  it('missing file → Script not found', () => {
    expect(() => loadScript('/nope.ts')).toThrow(/Script not found/);
  });

  it('invalid export → did not evaluate to a VideoScript', () => {
    expect(() => loadScript(fixture('invalid-export.ts'))).toThrow(
      /did not evaluate to a VideoScript/,
    );
  });

  it('stdout pollution → valid JSON hint', () => {
    expect(() => loadScript(fixture('polluted-stdout.ts'))).toThrow(
      /valid JSON|pollutes the output channel/,
    );
  });

  it('nested default unwrap (module.default.default)', () => {
    const script = loadScript(fixture('nested-default.ts'));
    expect(script.title).toBe('nested');
    expect(script.scenes).toHaveLength(1);
  });

  // Bare-specifier resolution (OBS-6, fixed by plan 012): findToolRoot walks
  // up to the package.json, so the resolver targets `<root>/dist/index.js`
  // (or `<root>/src/index.ts` when unbuilt — the subprocess runs under tsx,
  // which loads TS fine). Runs everywhere: vitest, `npm run dev`, and the
  // bundled production layout.
  it('resolves the package name from any cwd (bare specifier)', () => {
    const script = loadScript(fixture('bare-specifier.ts'));
    expect(script.title).toBe('bare');
  });
});
