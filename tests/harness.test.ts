import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';

function makeMockProc(events: Record<string, (cb: any) => void> = {}) {
  const listeners: Record<string, (...args: any[]) => void> = {};
  return {
    stdin: { destroy: false },
    stderr: { on: vi.fn((_ev: string, cb: any) => { listeners[_ev] = cb; }) },
    on: vi.fn((ev: string, cb: any) => { listeners[ev] = cb; }),
    listeners,
  };
}

vi.mock('child_process', () => ({
  spawn: vi.fn().mockReturnValue(makeMockProc()),
  execSync: vi.fn(),
}));

describe('harness', () => {
  let startFfmpeg: typeof import('../src/harness.js').startFfmpeg;
  let renderWithBackground: typeof import('../src/harness.js').renderWithBackground;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => undefined);
    const childProc = await import('child_process');
    (childProc.spawn as any).mockReturnValue(makeMockProc());
    const mod = await import('../src/harness.js');
    startFfmpeg = mod.startFfmpeg;
    renderWithBackground = mod.renderWithBackground;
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

  it('renderWithBackground uses filter_complex with image background', async () => {
    const { spawn } = await import('child_process');
    const promise = renderWithBackground('/tmp/raw.mp4', '/tmp/output/video.mp4', 30, 1024, 640, {
      imagePath: '/wallpaper.png',
      shadow: true,
      padding: 40,
      shadowBlur: 12,
      shadowOpacity: 0.45,
      shadowOffsetX: 6,
      shadowOffsetY: 6,
    });

    const [, args] = (spawn as any).mock.calls[0];
    expect(args).toContain('-i');
    expect(args).toContain('/tmp/raw.mp4');
    expect(args).toContain('-i');
    expect(args).toContain('/wallpaper.png');
    expect(args).toContain('-filter_complex');
    const fcIdx = args.indexOf('-filter_complex');
    const fc = args[fcIdx + 1];
    expect(fc).toContain('colorchannelmixer');
    expect(fc).toContain('gblur=sigma=6');
    expect(fc).toContain('gblur=sigma=24');
    expect(fc).toMatch(/pad=iw\+\d+:/);
    expect(fc).toContain('overlay');
    expect(fc).toContain('scale=1024:640');
    expect(fc).toContain('format=yuv420p');
    expect(args).not.toContain('-vf');
    expect(args).not.toContain('-pix_fmt');

    // Resolve the promise so the test doesn't hang
    const proc = (spawn as any).mock.results[0].value;
    proc.listeners.exit(0);
    await promise;
  });

  it('renderWithBackground supports object-style padding', async () => {
    const { spawn } = await import('child_process');
    const promise = renderWithBackground('/tmp/raw.mp4', '/tmp/output/video.mp4', 30, 1024, 640, {
      color: '#1e1e2e',
      shadow: true,
      padding: { top: 20, bottom: 30, left: 40, right: 50 },
    });

    const [, args] = (spawn as any).mock.calls[0];
    const fcIdx = args.indexOf('-filter_complex');
    const fc = args[fcIdx + 1];
    // outW = 1024 + 40 + 50 = 1114, outH = 640 + 20 + 30 = 690
    expect(fc).toMatch(/color=c=#1e1e2e:s=1114x690:r=30/);
    // padX = 40, padY = 20 — recording placed at (40,20)
    expect(fc).toContain('overlay=40:20,format=yuv420p');

    const proc = (spawn as any).mock.results[0].value;
    proc.listeners.exit(0);
    await promise;
  });

  it('renderWithBackground uses color source with background-color', async () => {
    const { spawn } = await import('child_process');
    const promise = renderWithBackground('/tmp/raw.mp4', '/tmp/output/video.mp4', 30, 1024, 640, {
      color: '#2d2d2d',
      shadow: true,
      padding: 40,
    });

    const [, args] = (spawn as any).mock.calls[0];
    expect(args).toContain('-i');
    expect(args).toContain('/tmp/raw.mp4');
    expect(args).toContain('-filter_complex');
    const fcIdx = args.indexOf('-filter_complex');
    const fc = args[fcIdx + 1];
    expect(fc).toMatch(/color=c=#2d2d2d:s=1104x720:r=30/);
    expect(fc).toContain('colorchannelmixer');
    expect(fc).toContain('gblur=sigma=6');
    expect(fc).toContain('gblur=sigma=24');
    expect(fc).toMatch(/pad=iw\+\d+:/);
    expect(fc).toContain('shortest=1');
    expect(fc).toContain('format=yuv420p');
    expect(args).not.toContain('-vf');

    const proc = (spawn as any).mock.results[0].value;
    proc.listeners.exit(0);
    await promise;
  });
});
