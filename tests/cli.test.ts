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
    expect(opts).toContain('--verbose');
    expect(opts).toContain('--plugin-timeout');
    expect(opts).toContain('--no-frame-duplication');
    expect(opts).toContain('--partial');
    expect(opts).toContain('--width');
    expect(opts).toContain('--height');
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

  it('has validate and doctor', async () => {
    const program = await buildProgram();
    expect(program.commands.find((c: any) => c.name() === 'validate')).toBeDefined();
    expect(program.commands.find((c: any) => c.name() === 'doctor')).toBeDefined();
  });

  it('version from package.json', async () => {
    const program = await buildProgram();
    expect(program.version()).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
