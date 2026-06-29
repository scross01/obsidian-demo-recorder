import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';

vi.mock('child_process', () => ({
  spawn: vi.fn().mockReturnValue({
    stdin: { destroy: false },
    stderr: { on: vi.fn() },
  }),
  execSync: vi.fn(),
}));

describe('harness', () => {
  let startFfmpeg: typeof import('../src/harness.js').startFfmpeg;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    const mod = await import('../src/harness.js');
    startFfmpeg = mod.startFfmpeg;
  });

  it('startFfmpeg spawns ffmpeg with correct arguments', async () => {
    const { spawn } = await import('child_process');
    startFfmpeg('/tmp/output/video.mp4', 30, 1024, 640);

    expect(spawn).toHaveBeenCalledTimes(1);
    const [, args, opts] = (spawn as any).mock.calls[0];
    expect(args[0]).toBe('-y');
    expect(args).toContain('-f');
    expect(args).toContain('image2pipe');
    expect(args).toContain('-framerate');
    expect(args).toContain('30');
    expect(args).toContain('-c:v');
    expect(args).toContain('libx264');
    expect(args).toContain('-pix_fmt');
    expect(args).toContain('yuv420p');
    expect(args).toContain('-vf');
    expect(args).toContain('scale=1024:640');
    expect(args).toContain('/tmp/output/video.mp4');
    expect(opts.stdio).toEqual(['pipe', 'ignore', 'pipe']);
  });
});
