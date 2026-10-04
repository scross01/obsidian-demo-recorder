import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

async function buildProgram() {
  const mod = await import('../src/cli.js');
  return mod.program;
}

describe('CLI', () => {
  it('record has all PRD options', async () => {
    const program = await buildProgram();
    const cmd = program.commands.find((c: any) => c.name() === 'record');
    expect(cmd).toBeDefined();
    const opts = cmd!.options.map((o: any) => o.long);
    expect(opts).toContain('--vault');
    expect(opts).toContain('--vault-config');
    expect(opts).toContain('--plugin-path');
    expect(opts).toContain('--obsidian-path');
    expect(opts).toContain('--obsidian-command');
    expect(opts).toContain('--cdp-port');
    expect(opts).toContain('--fps');
    expect(opts).toContain('--resolution');
    expect(opts).toContain('--output-dir');
    expect(opts).toContain('--no-cursor');
    expect(opts).toContain('--no-overlay');
    expect(opts).toContain('--screenshots');
    expect(opts).toContain('--stills');
    expect(opts).toContain('--stills-scale');
    expect(opts).toContain('--preview');
    expect(opts).toContain('--verbose');
    expect(opts).toContain('--plugin-timeout');
    expect(opts).toContain('--no-frame-duplication');
    expect(opts).toContain('--partial');
    expect(opts).toContain('--width');
    expect(opts).toContain('--height');
    expect(opts).toContain('--action-delay');
    expect(opts).toContain('--scene-delay');
    expect(opts).toContain('--crf');
    expect(opts).toContain('--preset');
    // PERF-02: defaults preserve historical pacing
    const actionDelay = cmd!.options.find((o: { long?: string }) => o.long === '--action-delay');
    const sceneDelay = cmd!.options.find((o: { long?: string }) => o.long === '--scene-delay');
    expect(actionDelay!.defaultValue).toBe('300');
    expect(sceneDelay!.defaultValue).toBe('1000');
    // PERF-04: defaults preserve historical encode output
    const crf = cmd!.options.find((o: { long?: string }) => o.long === '--crf');
    const preset = cmd!.options.find((o: { long?: string }) => o.long === '--preset');
    expect(crf!.defaultValue).toBe('23');
    expect(preset!.defaultValue).toBe('ultrafast');
  });

  it('gif has fps/width/loop', async () => {
    const program = await buildProgram();
    const cmd = program.commands.find((c: any) => c.name() === 'gif');
    expect(cmd).toBeDefined();
    const opts = cmd!.options.map((o: any) => o.long);
    expect(opts).toContain('--fps');
    expect(opts).toContain('--width');
    expect(opts).toContain('--no-loop');
  });

  it('has validate, verify and doctor', async () => {
    const program = await buildProgram();
    expect(program.commands.find((c: any) => c.name() === 'validate')).toBeDefined();
    expect(program.commands.find((c: any) => c.name() === 'verify')).toBeDefined();
    expect(program.commands.find((c: any) => c.name() === 'doctor')).toBeDefined();
  });

  it('version from package.json', async () => {
    const program = await buildProgram();
    expect(program.version()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('declares odr as a bin alias of the same target', async () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(pkg.bin['odr']).toBe(pkg.bin['obsidian-demo-recorder']);
    // The project name itself is never shortened.
    expect(pkg.name).toBe('obsidian-demo-recorder');
  });

  it('parses argv for every install layout, not just the global one', async () => {
    const { isDirectRun } = await import('../src/cli.js');
    const self = '/pkg/dist/cli.js';
    for (const entry of [
      '/usr/local/bin/odr', // global npm link
      '/usr/local/bin/obsidian-demo-recorder',
      '/p/node_modules/.bin/odr', // local install — the suffix test missed this
      '/p/node_modules/.bin/obsidian-demo-recorder',
      '/p/dist/cli.js', // node dist/cli.js
      '/p/bin/obsidian-demo-recorder', // the repo's own bin script
    ]) {
      expect(isDirectRun(entry, self), entry).toBe(true);
    }
    // Imported as a library, it must not swallow the host's argv.
    expect(isDirectRun('/other/tool.js', self)).toBe(false);
  });

  it('review is registered, and editor kept --port (plan 064)', async () => {
    const program = await buildProgram();
    const review = program.commands.find((c: any) => c.name() === 'review');
    expect(review).toBeDefined();
    const opts = review!.options.map((o: any) => o.long);
    expect(opts).toContain('--port');
    expect(opts).toContain('--output-dir');
    // The script is REQUIRED here — with no script there is no output
    // directory to preflight, so the command would have nothing to review.
    expect(review!.registeredArguments[0].required).toBe(true);

    // editor shares the port validator now; it must keep the flag.
    const editor = program.commands.find((c: any) => c.name() === 'editor');
    expect(editor!.options.map((o: any) => o.long)).toContain('--port');
    expect(editor!.options.map((o: any) => o.long)).toContain('--output-dir');
  });
});
