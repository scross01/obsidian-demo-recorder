// SEC-01: doctor must never pass OBSIDIAN_PATH through a shell string.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return {
    ...actual,
    execFileSync: vi.fn(),
    execSync: vi.fn(),
  };
});

import { execFileSync } from 'child_process';

describe('doctor (SEC-01)', () => {
  let tmp: string;
  let savedPath: string | undefined;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    savedPath = process.env.OBSIDIAN_PATH;
    tmp = path.join(os.tmpdir(), `odr-fake-obsidian-${Date.now()}`);
    fs.writeFileSync(tmp, '');
    process.env.OBSIDIAN_PATH = tmp;
    vi.mocked(execFileSync).mockReset();
    vi.mocked(execFileSync).mockImplementation(((bin: string | string[]) => {
      if (bin === tmp) return '1.7.7\n';
      throw new Error('not found'); // ffmpeg / other probes
    }) as typeof execFileSync);
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    if (savedPath === undefined) delete process.env.OBSIDIAN_PATH;
    else process.env.OBSIDIAN_PATH = savedPath;
    fs.rmSync(tmp, { force: true });
  });

  it('queries Obsidian with execFileSync(binPath, ["--version"]) — never a shell string', async () => {
    const { run } = await import('../src/commands/doctor.js');
    await run();

    const obsidianCalls = vi
      .mocked(execFileSync)
      .mock.calls.filter((c) => c[0] === tmp);
    expect(obsidianCalls.length).toBeGreaterThanOrEqual(1);
    expect(obsidianCalls[0][1]).toEqual(['--version']);
    expect(obsidianCalls[0][2]).toEqual(expect.objectContaining({ timeout: 5000 }));

    // The shell-injection shape would be a single string containing both the
    // path and the flag (e.g. "<path> --version"). The flag must live in args.
    for (const call of vi.mocked(execFileSync).mock.calls) {
      if (typeof call[0] === 'string') {
        expect(call[0]).not.toContain('--version');
      }
    }
  });
});
