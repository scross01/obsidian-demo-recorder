import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';

// The doctor call-site test runs doctor.run() for real; its prerequisite
// probes must not escape into the machine. vi.mock is per test file — the
// identical mock in tests/doctor.test.ts does not apply here. Without this,
// execFileSync actually boots /Applications/Obsidian.app with --version on
// macOS (Electron ignores --version semantics) until the 5s timeout kills it.
vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return {
    ...actual,
    execFileSync: vi.fn(() => {
      throw new Error('not found');
    }),
    execSync: vi.fn(() => {
      throw new Error('not found');
    }),
  };
});

import { colorMode, useUtf8Box, brandHeader } from '../src/brand.js';

/**
 * Plan 048: the branded CLI header. The capability probes are pure (env and
 * TTY are injectable), so these tests never mutate globals except where a
 * call site reads `process.env` directly — those use the save/restore pattern
 * from tests/doctor.test.ts.
 */

/** A base env that would colour a real terminal, so each test states only what it overrides. */
const env = (
  overrides: Record<string, string | undefined>,
): Record<string, string | undefined> => ({
  TERM: 'xterm-256color',
  ...overrides,
});

// Built from a string so the control character never appears in a regex
// literal (no-control-regex).
const ESC = '\x1b';
const stripAnsi = (s: string): string => s.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '');

describe('brand colorMode', () => {
  it('NO_COLOR wins over everything (no-color.org)', () => {
    expect(colorMode(env({ NO_COLOR: '1' }), true)).toBe('none');
    expect(colorMode(env({ NO_COLOR: '', FORCE_COLOR: '1' }), true)).toBe('256');
  });

  it('ODR_NO_BRAND is a hard opt-out', () => {
    expect(colorMode(env({ ODR_NO_BRAND: '1' }), true)).toBe('none');
  });

  it('FORCE_COLOR colours even a pipe (screenshot/test escape hatch)', () => {
    expect(colorMode(env({ FORCE_COLOR: '1' }), false)).toBe('256');
    // "0" is the documented off value — it falls through to the TTY test.
    expect(colorMode(env({ FORCE_COLOR: '0' }), false)).toBe('none');
  });

  it('no terminal, no colour', () => {
    expect(colorMode(env({}), false)).toBe('none');
  });

  it('TERM=dumb or unset means do not guess', () => {
    expect(colorMode(env({ TERM: 'dumb' }), true)).toBe('none');
    expect(colorMode(env({ TERM: undefined }), true)).toBe('none');
  });

  it('a 256-colour terminal gets the palette', () => {
    expect(colorMode(env({}), true)).toBe('256');
    expect(colorMode(env({ TERM: 'screen-256color' }), true)).toBe('256');
  });

  it('COLORTERM=truecolour counts as 256 even without 256color in TERM', () => {
    expect(colorMode(env({ TERM: 'xterm', COLORTERM: 'truecolor' }), true)).toBe('256');
    expect(colorMode(env({ TERM: 'xterm', COLORTERM: '24bit' }), true)).toBe('256');
  });

  it('a 16-colour terminal is deliberately left uncoloured (brand rule)', () => {
    expect(colorMode(env({ TERM: 'xterm' }), true)).toBe('none');
    expect(colorMode(env({ TERM: 'vt100' }), true)).toBe('none');
    expect(colorMode(env({ TERM: 'linux' }), true)).toBe('none');
  });
});

describe('brand useUtf8Box', () => {
  it('first set locale variable wins: LC_ALL over LC_CTYPE over LANG', () => {
    expect(useUtf8Box(env({ LANG: 'en_US.UTF-8' }))).toBe(true);
    expect(useUtf8Box(env({ LANG: 'en_US.UTF-8', LC_ALL: 'C' }))).toBe(false);
    expect(useUtf8Box(env({ LANG: 'C', LC_CTYPE: 'en_US.utf8' }))).toBe(true);
  });

  it('matches utf8 case-insensitively', () => {
    expect(useUtf8Box(env({ LANG: 'en_US.utf-8' }))).toBe(true);
    expect(useUtf8Box(env({ LANG: 'C' }))).toBe(false);
  });

  it('no locale signals at all assumes a modern UTF-8 terminal', () => {
    expect(useUtf8Box(env({ LANG: undefined, LC_ALL: undefined, LC_CTYPE: undefined }))).toBe(true);
  });

  it('ODR_NO_BRAND opts out of the box glyphs too', () => {
    expect(useUtf8Box(env({ ODR_NO_BRAND: '1', LANG: 'en_US.UTF-8' }))).toBe(false);
  });
});

describe('brandHeader layout', () => {
  it('plain form: three lines, 28 columns each, zero escapes', () => {
    const out = brandHeader({ color: false, utf8: true });
    const lines = out.split('\n');
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      expect(line.includes(ESC)).toBe(false);
      expect([...line]).toHaveLength(28);
    }
    expect(lines[0]).toBe(`╭─┬─╮ ${'─'.repeat(22)}`);
    expect(lines[1]).toBe('│≡│▶│ Obsidian Demo Recorder');
    expect(lines[2]).toBe(`╰─┴─╯ ${'─'.repeat(22)}`);
  });

  it('colour form: violet box, grey rules, split wordmark, reset per line', () => {
    const lines = brandHeader({ color: true, utf8: true }).split('\n');
    expect(lines[0]).toBe(`\x1b[38;5;99m╭─┬─╮\x1b[0m \x1b[38;5;244m${'─'.repeat(22)}\x1b[0m`);
    expect(lines[1]).toBe('\x1b[38;5;99m│≡│▶│\x1b[0m Obsidian \x1b[38;5;99mDemo Recorder\x1b[0m');
    expect(lines[1]).not.toContain('\x1b[38;5;99mObsidian');
    expect(lines[2]).toBe(`\x1b[38;5;99m╰─┴─╯\x1b[0m \x1b[38;5;244m${'─'.repeat(22)}\x1b[0m`);
    for (const line of lines) expect(line.endsWith('\x1b[0m')).toBe(true);
    // The stripped layout is identical to the plain form.
    expect(lines.map(stripAnsi)).toEqual(brandHeader({ color: false, utf8: true }).split('\n'));
  });

  it('ASCII form keeps the same 29-column layout for non-UTF-8 locales', () => {
    const lines = brandHeader({ color: false, utf8: false }).split('\n');
    expect(lines).toHaveLength(3);
    for (const line of lines) expect([...line]).toHaveLength(28);
    expect(lines[1]).toBe('|=|>| Obsidian Demo Recorder');
    expect(brandHeader({ color: false, utf8: false })).not.toContain('╭');
  });

  it('ODR_NO_BRAND disables the whole block, not just the colour', () => {
    const saved = process.env.ODR_NO_BRAND;
    process.env.ODR_NO_BRAND = '1';
    try {
      expect(brandHeader()).toBe('');
      expect(brandHeader({ color: true, utf8: true })).toBe('');
    } finally {
      if (saved === undefined) delete process.env.ODR_NO_BRAND;
      else process.env.ODR_NO_BRAND = saved;
    }
  });
});

describe('brand header call sites', () => {
  let savedNoColor: string | undefined;
  let savedLcAll: string | undefined;

  beforeEach(() => {
    savedNoColor = process.env.NO_COLOR;
    savedLcAll = process.env.LC_ALL;
    // Deterministic output for the call-site assertions: plain box, no colour,
    // whatever the invoking terminal happens to be.
    process.env.NO_COLOR = '1';
    process.env.LC_ALL = 'en_US.UTF-8';
  });

  afterEach(() => {
    if (savedNoColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = savedNoColor;
    if (savedLcAll === undefined) delete process.env.LC_ALL;
    else process.env.LC_ALL = savedLcAll;
    vi.restoreAllMocks();
  });

  it('--help renders the lockup before the usage block (commander pre-help hook)', async () => {
    const { program } = await import('../src/cli.js');
    let out = '';
    program.configureOutput({ writeOut: (s: string) => (out += s) });
    program.outputHelp();
    expect(out.startsWith('╭─┬─╮ ──')).toBe(true);
    expect(out).toContain('Usage: obsidian-demo-recorder');
    // helpInformation() is the built-in help only — the hook must not leak there.
    expect(program.helpInformation().startsWith('Usage:')).toBe(true);
  });

  it('doctor prints the lockup, then a blank line, then its first check', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { run } = await import('../src/commands/doctor.js');
    await run();
    const calls = logSpy.mock.calls.map((c) => String(c[0]));
    // Spelled out rather than compared to brandHeader() so a layout change has
    // to be acknowledged here, not silently absorbed.
    const header = [
      `╭─┬─╮ ${'─'.repeat(22)}`,
      '│≡│▶│ Obsidian Demo Recorder',
      `╰─┴─╯ ${'─'.repeat(22)}`,
    ].join('\n');
    expect(calls[0]).toBe(`${header}\n`);
    expect(calls[1]).toBe('▸ Checking prerequisites...\n');
  });

  it('editor prints the banner between the port check and the server start', () => {
    const src = readFileSync(new URL('../src/commands/editor.ts', import.meta.url), 'utf8');
    // Both anchors are call sites, not literals: this test is about ORDERING.
    // `--port` was validated inline until plan 064 factored the check into
    // resolvePortOption() so `review` shares it; the exact message string and
    // the full server argument list moved, the order did not.
    const portCheck = src.indexOf('resolvePortOption(opts.port)');
    const banner = src.indexOf('printBrandHeader();');
    const serverStart = src.indexOf('startEditorServer({ scriptPath');
    expect(portCheck).toBeGreaterThan(-1);
    expect(banner).toBeGreaterThan(portCheck);
    expect(serverStart).toBeGreaterThan(banner);
  });
});
