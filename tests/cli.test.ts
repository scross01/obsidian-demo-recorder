import { describe, it, expect } from 'vitest';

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
});
