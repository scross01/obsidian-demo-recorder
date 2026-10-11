import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import zlib from 'zlib';
import type { CDPSession } from 'playwright';
import type { ChildProcess } from 'child_process';

type SpawnLike = {
  mock: {
    calls: Array<[string, string[], unknown]>;
    results: Array<{ value: { listeners: Record<string, (...a: unknown[]) => void> } }>;
  };
};
function lastSpawnArgs(spawn: unknown): string[] {
  const calls = (spawn as SpawnLike).mock.calls;
  return calls[calls.length - 1][1];
}
function lastSpawnResult(spawn: unknown) {
  const results = (spawn as SpawnLike).mock.results;
  return results[results.length - 1].value;
}

function makeMockProc(events: Record<string, (cb: any) => void> = {}) {
  const listeners: Record<string, (...args: any[]) => void> = {};
  return {
    stdin: { destroy: false },
    stderr: {
      on: vi.fn((_ev: string, cb: any) => {
        listeners[_ev] = cb;
      }),
    },
    on: vi.fn((ev: string, cb: any) => {
      listeners[ev] = cb;
    }),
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

  // CORR-03: per-invocation frame counter + listener detach.
  // signal-handler removal asserted in plan 009.
  it('startScreencast returns an independent handle per invocation and detaches', async () => {
    const { startScreencast } = await import('../src/harness.js');

    type FrameHandler = (params: { data: string; sessionId: number }) => unknown;
    const listeners: Record<string, FrameHandler[]> = {};
    const session = {
      on: vi.fn((ev: string, cb: FrameHandler) => {
        (listeners[ev] ??= []).push(cb);
      }),
      off: vi.fn((ev: string, cb: FrameHandler) => {
        const arr = listeners[ev] ?? [];
        const i = arr.indexOf(cb);
        if (i >= 0) arr.splice(i, 1);
      }),
      send: vi.fn().mockResolvedValue(undefined),
    };
    const writes: Buffer[] = [];
    const ffmpeg = {
      stdin: {
        write: (b: Buffer) => {
          writes.push(b);
          return true;
        },
        destroyed: false,
        end: vi.fn(),
        on: vi.fn(),
      },
      exitCode: 0,
      once: vi.fn(),
    } as unknown as ChildProcess;

    const emitFrame = async (handler: FrameHandler) =>
      handler({ data: Buffer.from('png').toString('base64'), sessionId: 1 });

    const h1 = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, false);
    expect(h1.getFrameCount()).toBe(0);
    const h1cb = listeners['Page.screencastFrame'][0];
    await emitFrame(h1cb);
    await emitFrame(h1cb);
    expect(h1.getFrameCount()).toBe(2);
    expect(writes.length).toBe(2);

    h1.detach();
    expect(session.off).toHaveBeenCalledWith('Page.screencastFrame', h1cb);
    expect(listeners['Page.screencastFrame'] ?? []).toHaveLength(0);

    // A second recording starts from zero — no shared module-level counter.
    const h2 = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, false);
    const h2cb = listeners['Page.screencastFrame'][0];
    expect(h2.getFrameCount()).toBe(0);
    await emitFrame(h2cb);
    expect(h2.getFrameCount()).toBe(1);
    expect(h1.getFrameCount()).toBe(2);

    h2.detach();
    expect(session.off).toHaveBeenCalledWith('Page.screencastFrame', h2cb);
    expect(session.off).toHaveBeenCalledTimes(2);
  });

  // PERF-05: bounded frame duplication + backpressure + ack-per-frame
  function makeFrameSession() {
    const listeners: Record<
      string,
      Array<(p: { data: string; sessionId: number }) => unknown>
    > = {};
    const session = {
      on: vi.fn((ev: string, cb: (p: { data: string; sessionId: number }) => unknown) => {
        (listeners[ev] ??= []).push(cb);
      }),
      off: vi.fn(),
      send: vi.fn().mockResolvedValue(undefined),
    };
    return { listeners, session };
  }

  function makeFfmpeg(writeImpl: (buf: Buffer) => boolean) {
    const stdinListeners: Record<string, Array<() => void>> = {};
    const write = vi.fn(writeImpl);
    const ffmpeg = {
      stdin: {
        write,
        destroyed: false,
        end: vi.fn(),
        on: vi.fn((ev: string, cb: () => void) => {
          (stdinListeners[ev] ??= []).push(cb);
        }),
      },
      exitCode: 0,
      once: vi.fn(),
    } as unknown as ChildProcess;
    return { write, stdinListeners, ffmpeg };
  }

  const framePayload = { data: Buffer.from('png').toString('base64'), sessionId: 1 };

  it('frame duplication clamped to fps*2 after a 5s stall; ack per frame (PERF-05)', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);

    await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload);
    expect(write).toHaveBeenCalledTimes(1);

    // 5 s gap at 30 fps → floor(150) unclamped; clamp fps*2=60 → ≤ 60 writes here
    nowSpy.mockReturnValue(1_000_000 + 5_000);
    await cb({ ...framePayload, sessionId: 2 });
    expect(write.mock.calls.length).toBeLessThanOrEqual(1 + 60);
    expect(write.mock.calls.length).toBeGreaterThan(1); // dups still happen, just bounded

    const acks = session.send.mock.calls.filter((c) => c[0] === 'Page.screencastFrameAck');
    expect(acks.length).toBe(2);
    expect(acks[0][1]).toEqual({ sessionId: 1 });
    expect(acks[1][1]).toEqual({ sessionId: 2 });

    nowSpy.mockRestore();
  });

  it('catch-up rounds to the nearest frame, so gaps do not shave time off the video', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(3_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload); // first frame: 1 write, no catch-up possible yet
    expect(write).toHaveBeenCalledTimes(1);

    // 50ms is 1.5 frames. Truncating writes 1 frame and silently loses 17ms of
    // the video; rounding writes 2. The error becomes a coin flip per gap
    // instead of a one-way ratchet — which is what made every recorded marker
    // drift later than the frame it names.
    nowSpy.mockReturnValue(3_000_000 + 50);
    await cb({ ...framePayload, sessionId: 2 });
    expect(write).toHaveBeenCalledTimes(3); // 2 frames for this gap + the first

    // A gap shorter than one frame is ABSORBED: it costs no frame of video
    // (its content carries into the slot instead). Writing it anyway would
    // make the video longer than the wall clock — every CDP burst adds an
    // unaccounted frame; measured 2026-10-10 at ~7 frames per 30 s demo.
    nowSpy.mockReturnValue(3_000_000 + 50 + 10);
    await cb({ ...framePayload, sessionId: 3 });
    expect(write).toHaveBeenCalledTimes(3);

    nowSpy.mockRestore();
  });

  it('sustained keystroke-cadence gaps do not inflate the video (rounding carry)', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload);
    // 12 frames at 50 ms — keystroke cadence. Each gap is ~1.5 frames, so
    // per-gap rounding rounds up (or down) EVERY time and the video drifts
    // ~33% long (or short) on that action. Measured 2026-10-10 on example.demo.ts:
    // typing alone left the video 783 ms longer than its own captureMs.
    // The carry diffuses the error: total = exactly round(600 ms) = 18 frames.
    for (let i = 1; i <= 12; i++) {
      nowSpy.mockReturnValue(10_000_000 + i * 50);
      await cb({ ...framePayload, sessionId: i + 1 });
    }
    expect(handle.getFrameCount()).toBe(1 + 18);
    expect(handle.stats().clampLostFrames).toBe(0);

    nowSpy.mockRestore();
  });

  it('an absorbed frame still carries its content forward to the next write', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(11_000_000);
    const frameBBuffer = Buffer.from('B');

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];
    const frameA = { data: Buffer.from('A').toString('base64'), sessionId: 1 };
    const frameB = { data: Buffer.from('B').toString('base64'), sessionId: 2 };

    await cb(frameA); // written
    nowSpy.mockReturnValue(11_000_000 + 10);
    await cb(frameB); // sub-frame gap: absorbed, no write…
    expect(write).toHaveBeenCalledTimes(1);

    // …but every frame the tail writes from here is the LATEST content.
    // A burst can carry the moment something appears (the endCard paint
    // right before the last static hold is exactly this case); dropping the
    // buffer would leave the video showing the pre-burst frame forever.
    nowSpy.mockReturnValue(11_000_000 + 1_000);
    handle.flushTail();
    expect(write.mock.calls.length).toBeGreaterThan(1);
    for (const [buf] of write.mock.calls.slice(1)) {
      expect(buf).toEqual(frameBBuffer);
    }

    nowSpy.mockRestore();
  });

  it('stats: origin is the first frame, and the clamp counts what it dropped', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(4_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    // Nothing captured yet: no origin, no end, no frames. Reporting a start
    // time here would be the head-gap bug all over again.
    expect(handle.stats()).toMatchObject({ startedAt: null, endedAt: null, frames: 0 });

    const cb = listeners['Page.screencastFrame'][0];
    await cb(framePayload);
    expect(handle.stats().startedAt).toBe(4_000_000);

    // A 5s stall: 150 frames are owed, PERF-05 sends 60. The other 90 are
    // real seconds the wall clock charged for and the video does not hold.
    nowSpy.mockReturnValue(4_000_000 + 5_000);
    await cb({ ...framePayload, sessionId: 2 });
    expect(handle.stats().frames).toBe(1 + 60);
    expect(handle.stats().clampLostFrames).toBe(150 - 60);

    nowSpy.mockRestore();
  });

  // The clamp bounds BURSTS; what it refuses must be owed back, not lost.
  // Measured on example.demo.ts (2026-10-10): a `wait 2000` near the end left
  // the video 927 ms SHORT of its own sidecar's captureMs, shifting every
  // marker after it.
  it('clamp debt is repaid at most one frame per arriving frame', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(7_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload);
    nowSpy.mockReturnValue(7_000_000 + 5_000);
    await cb({ ...framePayload, sessionId: 2 });
    // 150 owed, 60 sent: the other 90 are owed back, not written off.
    expect(handle.stats().clampLostFrames).toBe(150 - 60);

    // The next arriving frame repays exactly one — never a burst (PERF-05).
    const before = write.mock.calls.length;
    nowSpy.mockReturnValue(7_000_000 + 5_033);
    await cb({ ...framePayload, sessionId: 3 });
    expect(write.mock.calls.length).toBe(before + 2); // 1 repayment + the new frame
    expect(handle.stats().clampLostFrames).toBe(150 - 60 - 1);

    nowSpy.mockRestore();
  });

  it('flushTail pays the whole outstanding debt, so the video matches the wall clock', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(8_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload);
    nowSpy.mockReturnValue(8_000_000 + 5_000);
    await cb({ ...framePayload, sessionId: 2 });
    expect(handle.stats().clampLostFrames).toBe(90);

    // 100 ms of tail (3 frames) plus every frame still owed: the capture is
    // over, no ack is pending, so the tail may pay the debt in one go.
    nowSpy.mockReturnValue(8_000_000 + 5_100);
    handle.flushTail();
    expect(handle.stats().frames).toBe(1 + 60 + 3 + 90);
    expect(handle.stats().clampLostFrames).toBe(0);

    nowSpy.mockRestore();
  });

  it('flushTail pays for the gap since the last frame and ends the capture', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(5_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];
    await cb(framePayload);
    expect(handle.stats().endedAt).toBeNull(); // still capturing

    // 200ms of tail, then the pipe closes: those 6 frames are time the video
    // covers and the timestamps describe.
    nowSpy.mockReturnValue(5_000_200);
    handle.flushTail();
    expect(handle.stats().frames).toBe(1 + 6);
    expect(handle.stats().endedAt).toBe(5_000_200);

    // Idempotent: a second flush must not pay for the same gap twice.
    handle.flushTail();
    expect(handle.stats().frames).toBe(1 + 6);

    nowSpy.mockRestore();
  });

  it('firstFrame resolves with the frame clock, and rejects when none arrives', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(6_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const pending = handle.firstFrame(50);
    const cb = listeners['Page.screencastFrame'][0];
    nowSpy.mockReturnValue(6_000_042);
    await cb(framePayload);

    await expect(pending).resolves.toBe(6_000_042);
    // Already satisfied afterwards — no second wait.
    await expect(handle.firstFrame(50)).resolves.toBe(6_000_042);
    nowSpy.mockRestore();

    // A capture that never gets a frame is a failure, not a silent zero-length
    // video: say so in a sentence the user can act on.
    const idle = makeFrameSession();
    const idle2 = makeFfmpeg(() => true);
    const never = await startScreencast(
      idle.session as unknown as CDPSession,
      idle2.ffmpeg,
      30,
      true,
    );
    await expect(never.firstFrame(20)).rejects.toThrow(/no screencast frame within 20ms/);
  });

  it('backpressure: write false → next frame skips duplication until drain (PERF-05)', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    let writeResult = true;
    const { write, stdinListeners, ffmpeg } = makeFfmpeg(() => writeResult);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(2_000_000);

    await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload); // first frame: 1 write
    expect(write).toHaveBeenCalledTimes(1);

    // Buffer fills during catch-up: writes start returning false
    writeResult = false;
    nowSpy.mockReturnValue(2_000_000 + 2_000);
    await cb({ ...framePayload, sessionId: 2 });
    const afterBackpressure = write.mock.calls.length;
    expect(afterBackpressure).toBeGreaterThan(1); // new frame + some dups in this burst

    // Next frame while backpressured: ONLY the new frame, no duplication
    nowSpy.mockReturnValue(2_000_000 + 4_000);
    await cb({ ...framePayload, sessionId: 3 });
    expect(write.mock.calls.length).toBe(afterBackpressure + 1);

    // Drain → duplication resumes, and the backpressured gap's debt starts
    // being repaid at one frame per arriving frame.
    writeResult = true;
    stdinListeners['drain'].forEach((fn) => fn());
    nowSpy.mockReturnValue(2_000_000 + 6_000);
    await cb({ ...framePayload, sessionId: 4 });
    expect(write.mock.calls.length).toBeGreaterThan(afterBackpressure + 1);

    const acks = session.send.mock.calls.filter((c) => c[0] === 'Page.screencastFrameAck');
    expect(acks.length).toBe(4);

    nowSpy.mockRestore();
  });

  it('backpressured gaps are owed back, not forgotten', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    let writeResult = true;
    const { write, stdinListeners, ffmpeg } = makeFfmpeg(() => writeResult);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(9_000_000);

    const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true);
    const cb = listeners['Page.screencastFrame'][0];

    await cb(framePayload);

    // Pipe fills: the burst is accepted (buffered), but the NEXT gap's dups
    // are never attempted — that gap must still be owed.
    writeResult = false;
    nowSpy.mockReturnValue(9_000_000 + 2_000);
    await cb({ ...framePayload, sessionId: 2 });
    expect(handle.stats().clampLostFrames).toBe(0); // writes buffered, not lost
    const whileBackpressured = write.mock.calls.length;
    nowSpy.mockReturnValue(9_000_000 + 4_000);
    await cb({ ...framePayload, sessionId: 3 });
    expect(write.mock.calls.length).toBe(whileBackpressured + 1); // new frame only
    // 60 frames owed for the skipped gap, minus the new frame being written.
    expect(handle.stats().clampLostFrames).toBe(59);

    // Drain: one frame of that debt is repaid alongside the normal catch-up.
    writeResult = true;
    stdinListeners['drain'].forEach((fn) => fn());
    nowSpy.mockReturnValue(9_000_000 + 6_000);
    await cb({ ...framePayload, sessionId: 4 });
    expect(handle.stats().clampLostFrames).toBe(58);

    nowSpy.mockRestore();
  });

  it('no duplication when frameDuplication=false (control for clamp test)', async () => {
    const { startScreencast } = await import('../src/harness.js');
    const { listeners, session } = makeFrameSession();
    const { write, ffmpeg } = makeFfmpeg(() => true);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(3_000_000);

    await startScreencast(session as unknown as CDPSession, ffmpeg, 30, false);
    const cb = listeners['Page.screencastFrame'][0];
    await cb(framePayload);
    nowSpy.mockReturnValue(3_000_000 + 5_000);
    await cb({ ...framePayload, sessionId: 2 });
    expect(write).toHaveBeenCalledTimes(2); // one per real frame, zero dups

    nowSpy.mockRestore();
  });

  // PERF-04: CRF/preset knobs
  it('startFfmpeg: default encode args are -crf 23 -preset ultrafast', async () => {
    const { spawn } = await import('child_process');
    startFfmpeg('/tmp/output/video.mp4', 30, 1024, 640);
    const args = lastSpawnArgs(spawn);
    expect(args[args.indexOf('-crf') + 1]).toBe('23');
    expect(args[args.indexOf('-preset') + 1]).toBe('ultrafast');
  });

  it('startFfmpeg: custom crf/preset are reflected', async () => {
    const { spawn } = await import('child_process');
    startFfmpeg('/tmp/output/video.mp4', 30, 1024, 640, { crf: 18, preset: 'medium' });
    const args = lastSpawnArgs(spawn);
    expect(args[args.indexOf('-crf') + 1]).toBe('18');
    expect(args[args.indexOf('-preset') + 1]).toBe('medium');
  });

  it('renderWithBackground: default and custom encode args', async () => {
    const { spawn } = await import('child_process');
    const bg = { color: '#2d2d2d', shadow: false, padding: 0 };
    const p1 = renderWithBackground('/tmp/raw.mp4', '/tmp/out1.mp4', 30, 100, 100, bg as never);
    const args1 = lastSpawnArgs(spawn);
    expect(args1[args1.indexOf('-crf') + 1]).toBe('23');
    expect(args1[args1.indexOf('-preset') + 1]).toBe('ultrafast');
    const proc1 = lastSpawnResult(spawn);
    proc1.listeners.exit(0);
    await p1;

    const p2 = renderWithBackground('/tmp/raw.mp4', '/tmp/out2.mp4', 30, 100, 100, bg as never, {
      crf: 18,
      preset: 'medium',
    });
    const args2 = lastSpawnArgs(spawn);
    expect(args2[args2.indexOf('-crf') + 1]).toBe('18');
    expect(args2[args2.indexOf('-preset') + 1]).toBe('medium');
    const proc2 = lastSpawnResult(spawn);
    proc2.listeners.exit(0);
    await p2;
  });

  // Plan 021: stopScreencast — the moov finalize handshake. A regression here
  // truncates every MP4 and would only surface in the opt-in E2E run.
  describe('stopScreencast', () => {
    function makeStopProc(
      overrides: Partial<{ exitCode: number | null; destroyed: boolean }> = {},
    ) {
      const exitCbs: Array<() => void> = [];
      const proc = {
        stdin: { end: vi.fn(), destroyed: overrides.destroyed ?? false },
        exitCode: overrides.exitCode ?? null,
        once: vi.fn((ev: string, cb: () => void) => {
          if (ev === 'exit') exitCbs.push(cb);
        }),
      } as unknown as ChildProcess;
      return { proc, exitCbs };
    }

    it('ends stdin and waits out a hung ffmpeg until the 10s cap resolves the promise', async () => {
      const { stopScreencast } = await import('../src/harness.js');
      const session = { send: vi.fn().mockResolvedValue(undefined) };
      const { proc } = makeStopProc();

      vi.useFakeTimers();
      try {
        let settled = false;
        const p = stopScreencast(session as unknown as CDPSession, proc).then(() => {
          settled = true;
        });
        // Drain the 200ms post-stop wait, then run the 10s cap to expiry.
        await vi.advanceTimersByTimeAsync(200);
        await vi.advanceTimersByTimeAsync(10_000);
        await p; // would hang (test timeout) if the cap never fired

        expect(session.send).toHaveBeenCalledWith('Page.stopScreencast');
        expect(proc.stdin!.end).toHaveBeenCalled();
        expect(settled).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('ffmpeg exit resolves before the 10s cap (no timeout wait)', async () => {
      const { stopScreencast } = await import('../src/harness.js');
      const session = { send: vi.fn().mockResolvedValue(undefined) };
      const { proc, exitCbs } = makeStopProc();

      vi.useFakeTimers();
      try {
        let settled = false;
        const p = stopScreencast(session as unknown as CDPSession, proc).then(() => {
          settled = true;
        });
        // Advance only past the 200ms post-stop drain — nowhere near 10s…
        await vi.advanceTimersByTimeAsync(500);
        // …then the process exits and the promise must settle on that alone.
        exitCbs.forEach((cb) => cb());
        await p;

        expect(settled).toBe(true);
        expect(proc.stdin!.end).toHaveBeenCalled();
        expect(proc.once).toHaveBeenCalledWith('exit', expect.any(Function));
      } finally {
        vi.useRealTimers();
      }
    });

    it('already-exited ffmpeg (exitCode set) resolves without registering an exit wait', async () => {
      const { stopScreencast } = await import('../src/harness.js');
      const session = { send: vi.fn().mockResolvedValue(undefined) };
      const { proc } = makeStopProc({ exitCode: 0, destroyed: true });

      await stopScreencast(session as unknown as CDPSession, proc);

      expect(session.send).toHaveBeenCalledWith('Page.stopScreencast');
      expect(proc.stdin!.end).not.toHaveBeenCalled(); // stdin already destroyed
      expect(proc.once).not.toHaveBeenCalled(); // nothing to wait for
    });
  });

  // Ubuntu 26.04 findings (2026-10-11): the encode is a forced scale of every
  // frame to the recording size, so a frame whose aspect ratio differs
  // stretches the whole video. HiDPI rounding (1024x640 at 1.333 → 1366x854)
  // must NOT trip the guard; a window at the wrong height must.
  describe('screencast aspect guard', () => {
    /** A minimal PNG whose IHDR carries the given size (CRCs not validated). */
    function pngPayload(width: number, height: number) {
      const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(width, 0);
      ihdr.writeUInt32BE(height, 4);
      ihdr[8] = 8; // bit depth
      ihdr[9] = 2; // colour type: truecolour
      const chunk = (type: string, data: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length, 0);
        return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]);
      };
      const png = Buffer.concat([
        sig,
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(Buffer.alloc(16))),
        chunk('IEND', Buffer.alloc(0)),
      ]);
      return { data: png.toString('base64'), sessionId: 1 };
    }

    it('rejects firstFrame when the frame aspect contradicts the recording size', async () => {
      const { startScreencast } = await import('../src/harness.js');
      const { listeners, session } = makeFrameSession();
      const { ffmpeg } = makeFfmpeg(() => true);

      const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true, {
        width: 1024,
        height: 640,
      });
      const cb = listeners['Page.screencastFrame'][0];
      // 1024x800 content captured for a 1024x640 recording — the Ubuntu bug.
      await cb(pngPayload(1024, 800));

      await expect(handle.firstFrame()).rejects.toThrow(
        /frames are 1024x800 but the recording is 1024x640/,
      );
      expect(handle.stats().startedAt).toBeNull(); // the capture never became a recording
    });

    it('accepts a HiDPI-rounded frame (1366x854 for 1024x640 is 0.03% off)', async () => {
      const { startScreencast } = await import('../src/harness.js');
      const { listeners, session } = makeFrameSession();
      const { write, ffmpeg } = makeFfmpeg(() => true);

      const handle = await startScreencast(session as unknown as CDPSession, ffmpeg, 30, true, {
        width: 1024,
        height: 640,
      });
      await listeners['Page.screencastFrame'][0](pngPayload(1366, 854));

      await expect(handle.firstFrame()).resolves.toBeGreaterThan(0);
      expect(write).toHaveBeenCalledTimes(1); // the frame still reaches ffmpeg
    });

    it('skips the guard for unparseable stub frames and when no size is expected', async () => {
      const { startScreencast } = await import('../src/harness.js');

      // Stub bytes are not a PNG: nothing to measure, nothing may throw.
      const stub = makeFrameSession();
      const stubFfmpeg = makeFfmpeg(() => true);
      const stubHandle = await startScreencast(
        stub.session as unknown as CDPSession,
        stubFfmpeg.ffmpeg,
        30,
        true,
        { width: 1024, height: 640 },
      );
      await stub.listeners['Page.screencastFrame'][0](framePayload);
      await expect(stubHandle.firstFrame()).resolves.toBeGreaterThan(0);

      // No `expected` → historical behavior: any frame size is accepted.
      const open = makeFrameSession();
      const openFfmpeg = makeFfmpeg(() => true);
      const openHandle = await startScreencast(
        open.session as unknown as CDPSession,
        openFfmpeg.ffmpeg,
        30,
        true,
      );
      await open.listeners['Page.screencastFrame'][0](pngPayload(1024, 800));
      await expect(openHandle.firstFrame()).resolves.toBeGreaterThan(0);
    });
  });
});
