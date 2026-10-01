import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('child_process')>();
  return { ...actual, execFileSync: vi.fn() };
});

import { execFileSync } from 'child_process';

describe('gif (CORR-07: never overwrite the input)', () => {
  beforeEach(() => {
    vi.mocked(execFileSync).mockClear();
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.exitCode = undefined;
  });

  async function runGif(input: string, opts: Record<string, unknown> = {}) {
    const { run } = await import('../src/commands/gif.js');
    await run(input, opts);
  }

  function lastCall() {
    const calls = vi.mocked(execFileSync).mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(1);
    const args = calls[calls.length - 1][1] as string[];
    return { input: args[args.indexOf('-i') + 1], output: args[args.length - 1] };
  }

  it('recording.mp4 → recording.gif (input preserved)', async () => {
    await runGif('recording.mp4');
    const { input, output } = lastCall();
    expect(input).toBe('recording.mp4');
    expect(output.endsWith('recording.gif')).toBe(true);
    expect(output).not.toBe('recording.mp4');
  });

  it('recording.MP4 → recording.gif (case-insensitive via path.parse)', async () => {
    await runGif('recording.MP4');
    const { input, output } = lastCall();
    expect(input).toBe('recording.MP4');
    expect(output.endsWith('recording.gif')).toBe(true);
    expect(output).not.toBe('recording.MP4');
  });

  it('recording.mov → recording.gif (source preserved)', async () => {
    await runGif('recording.mov');
    const { input, output } = lastCall();
    expect(input).toBe('recording.mov');
    expect(output.endsWith('recording.gif')).toBe(true);
    expect(output).not.toBe('recording.mov');
  });

  it('clip.gif → refuses to overwrite, ffmpeg not called, non-zero exit', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runGif('clip.gif');
    expect(vi.mocked(execFileSync)).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Refusing to overwrite'));
    errSpy.mockRestore();
  });

  it('clip.GIF → refuses to overwrite (case-insensitive guard), ffmpeg not called', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runGif('clip.GIF');
    expect(vi.mocked(execFileSync)).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Refusing to overwrite'));
    errSpy.mockRestore();
  });

  it('non-numeric fps → refused with ❌ before ffmpeg runs', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runGif('x.mp4', { fps: 'abc' });
    expect(vi.mocked(execFileSync)).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('❌'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('positive integer'));
    errSpy.mockRestore();
  });
});
