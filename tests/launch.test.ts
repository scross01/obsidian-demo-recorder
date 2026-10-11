import { describe, it, expect, vi, beforeAll, afterAll, type MockInstance } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

// ── shared mock controls (hoisted above imports) ─────────────────────────
const h = vi.hoisted(() => ({
  httpMode: 'ok' as 'ok' | 'fail' | 'hang',
  browser: { contexts: vi.fn(), close: vi.fn() } as Record<string, unknown>,
}));

vi.mock('http', () => ({
  default: {
    get: vi.fn((url: string, cb?: (res: { statusCode: number; resume: () => void }) => void) => {
      if (h.httpMode === 'ok') {
        cb?.({ statusCode: 200, resume: () => {} });
        return { on: vi.fn(), end: vi.fn() };
      }
      if (h.httpMode === 'hang') {
        // Socket connects but never responds; the plan-016 req.setTimeout
        // path must fire the error so deadline loops cannot hang.
        return {
          on: vi.fn((ev: string, handler: (e: Error) => void) => {
            if (ev === 'error') queueMicrotask(() => handler(new Error('CDP probe timeout')));
          }),
          setTimeout: vi.fn((_ms: number, cb: () => void) => {
            queueMicrotask(cb);
          }),
          destroy: vi.fn(),
          end: vi.fn(),
        };
      }
      return {
        on: vi.fn((ev: string, handler: (e: Error) => void) => {
          if (ev === 'error') queueMicrotask(() => handler(new Error('ECONNREFUSED')));
        }),
        end: vi.fn(),
      };
    }),
  },
}));

vi.mock('child_process', () => ({
  spawn: vi.fn(),
  execSync: vi.fn(() => ''), // lsof: no listener → skip port-kill (keeps tests fast)
}));

vi.mock('playwright', () => ({
  chromium: { connectOverCDP: vi.fn(async () => h.browser) },
  Browser: class {},
  Page: class {},
  CDPSession: class {},
}));

type SpawnedProc = {
  program: string;
  args: string[];
  opts: unknown;
  pid: number;
  exitCode: number | null;
  kill: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  handlers: Record<string, (...a: unknown[]) => void>;
  stderr: { on: ReturnType<typeof vi.fn> };
  stdin: {
    write: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
    destroyed: boolean;
    on: ReturnType<typeof vi.fn>;
  };
};

function makeProc(program: string, args: string[], opts: unknown): SpawnedProc {
  const handlers: Record<string, (...a: unknown[]) => void> = {};
  return {
    program,
    args,
    opts,
    handlers,
    pid: 4242,
    exitCode: null,
    kill: vi.fn(),
    // 'exit' fires on registration so cleanup promises resolve without the
    // 5s SIGKILL fallback ever arming a real wait. Other events are stored
    // so tests can emit them (e.g. ffmpeg 'error').
    once: vi.fn((ev: string, cb: (...a: unknown[]) => void) => {
      handlers[ev] = cb;
      if (ev === 'exit') cb();
    }),
    on: vi.fn((ev: string, cb: (...a: unknown[]) => void) => {
      handlers[ev] = cb;
    }),
    stderr: { on: vi.fn() },
    stdin: { write: vi.fn(() => true), end: vi.fn(), destroyed: false, on: vi.fn() },
  };
}

function makeConfig(tmp: string, tag: string, extra: Record<string, unknown> = {}) {
  return {
    vaultDir: path.join(tmp, 'vault'),
    userDataDir: path.join(tmp, `userdata-${tag}`),
    cdpPort: 9344,
    obsidianPath: '/Applications/FakeObsidian.app/Contents/MacOS/Obsidian',
    width: 640,
    height: 400,
    fps: 15,
    outputPath: path.join(tmp, `out-${tag}.raw.mp4`),
    ...extra,
  };
}

describe('launchObsidian (TEST-03)', () => {
  let tmp: string;
  const spawned: SpawnedProc[] = [];
  let killSpy: MockInstance<(pid: number, signal?: string | number | undefined) => true>;
  let launchElapsed = 0;
  let modalProbe!: {
    isVisible: ReturnType<typeof vi.fn>;
    waitFor: ReturnType<typeof vi.fn>;
    click: ReturnType<typeof vi.fn>;
  };
  let launchA: {
    cleanup: () => Promise<void>;
    startRecording: () => Promise<void>;
  };
  let countsBefore: { sigterm: number; sigint: number };
  let countsAfter: { sigterm: number; sigint: number };
  let page: {
    setViewportSize: ReturnType<typeof vi.fn>;
    evaluate: ReturnType<typeof vi.fn>;
    waitForSelector: ReturnType<typeof vi.fn>;
    locator: ReturnType<typeof vi.fn>;
    context: ReturnType<typeof vi.fn>;
  };
  let session: {
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
  /** Listeners registered on the fake CDP session, so a test can deliver the
   *  screencast frame startRecording() now waits for before resolving. */
  const sessionListeners = new Map<string, Array<(p: unknown) => unknown>>();
  const emitScreencastFrame = async (): Promise<void> => {
    for (const cb of sessionListeners.get('Page.screencastFrame') ?? []) {
      await cb({ data: Buffer.from('png').toString('base64'), sessionId: 1 });
    }
  };

  beforeAll(async () => {
    killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true);
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-launch-'));
    fs.mkdirSync(path.join(tmp, 'vault'), { recursive: true });

    const cp = await import('child_process');
    vi.mocked(cp.spawn).mockImplementation(((program: string, args: string[], opts: unknown) => {
      const proc = makeProc(program, args, opts);
      spawned.push(proc);
      return proc as never;
    }) as never);

    modalProbe = {
      isVisible: vi.fn().mockResolvedValue(false),
      waitFor: vi.fn().mockRejectedValue(new Error('hidden')),
      click: vi.fn().mockResolvedValue(undefined),
    };
    session = {
      on: vi.fn((ev: string, cb: (p: unknown) => unknown) => {
        (sessionListeners.get(ev) ?? sessionListeners.set(ev, []).get(ev)!).push(cb);
      }),
      off: vi.fn(),
      send: vi.fn(async () => ({})),
    };
    page = {
      setViewportSize: vi.fn(async () => {}),
      evaluate: vi.fn(async () => []),
      waitForSelector: vi.fn(async () => null),
      locator: vi.fn(() => ({
        // one shared element across probes/calls so tests can script visibility
        first: () => modalProbe,
      })),
      context: vi.fn(() => ({ newCDPSession: vi.fn(async () => session) })),
    };
    h.browser.contexts = () => [{ pages: () => [page] }];
    h.browser.close = vi.fn(async () => {});

    const { launchObsidian } = await import('../src/harness.js');
    countsBefore = {
      sigterm: process.listenerCount('SIGTERM'),
      sigint: process.listenerCount('SIGINT'),
    };
    const t0 = Date.now();
    launchA = (await launchObsidian(makeConfig(tmp, 'a'))) as never;
    launchElapsed = Date.now() - t0;
    countsAfter = {
      sigterm: process.listenerCount('SIGTERM'),
      sigint: process.listenerCount('SIGINT'),
    };
  });

  afterAll(async () => {
    await launchA?.cleanup?.();
    killSpy?.mockRestore();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('spawn args: program, user-data-dir, cdp port, vault last', () => {
    const obsidian = spawned.find((p) => p.args.some((a) => a.startsWith('--user-data-dir=')));
    expect(obsidian).toBeDefined();
    expect(obsidian!.program).toBe('/Applications/FakeObsidian.app/Contents/MacOS/Obsidian');
    expect(obsidian!.args).toContain(`--user-data-dir=${path.join(tmp, 'userdata-a')}`);
    expect(obsidian!.args).toContain('--remote-debugging-port=9344');
    expect(obsidian!.args[obsidian!.args.length - 1]).toBe(path.join(tmp, 'vault'));
    expect(obsidian!.opts).toEqual({ detached: false, stdio: 'ignore' });
  });

  it('registry written to userDataDir', () => {
    const raw = fs.readFileSync(path.join(tmp, 'userdata-a', 'obsidian.json'), 'utf8');
    const reg = JSON.parse(raw);
    expect(reg.vaults['odr-vault']).toMatchObject({
      path: path.join(tmp, 'vault'),
      open: true,
    });
    expect(reg.vaultTrust['odr-vault']).toBe(true);
    expect(reg.cli).toBe(true);
    expect(reg.frame).toBe('hidden');
  });

  it('connects over CDP, sizes the window, waits for workspace, evaluates chrome hooks', async () => {
    const { chromium } = await import('playwright');
    expect(chromium.connectOverCDP).toHaveBeenCalledWith('http://127.0.0.1:9344');
    expect(page.setViewportSize).toHaveBeenCalledWith({ width: 640, height: 400 });
    expect(page.waitForSelector).toHaveBeenCalledWith('.workspace-leaf', { timeout: 30_000 });
    // resize evaluate + modal-close evaluate (plan: chrome evaluates are observable)
    const evalCalls = page.evaluate.mock.calls;
    expect(evalCalls.length).toBeGreaterThanOrEqual(2);
    expect(typeof evalCalls[0][0]).toBe('function');
  });

  it('re-sizes the window AFTER boot — Obsidian restores its own bounds mid-startup (Ubuntu fix)', () => {
    const sizeCallIdx = page.evaluate.mock.calls
      .map((c, i) => (String(c[0]).includes('setSize') ? i : -1))
      .filter((i) => i >= 0);
    expect(sizeCallIdx.length).toBeGreaterThanOrEqual(2); // launch-time + post-boot
    const lastSizeOrder = Math.max(
      ...sizeCallIdx.map((i) => page.evaluate.mock.invocationCallOrder[i]),
    );
    const workspaceWaitOrder = page.waitForSelector.mock.invocationCallOrder[0];
    expect(lastSizeOrder).toBeGreaterThan(workspaceWaitOrder);
  });

  it('registers exactly one SIGTERM/SIGINT handler (plan 003-B wiring)', () => {
    expect(countsAfter.sigterm).toBe(countsBefore.sigterm + 1);
    expect(countsAfter.sigint).toBe(countsBefore.sigint + 1);
  });

  it('startRecording + cleanup: screencast detach, SIGTERM kill, signal handlers restored', async () => {
    const before = {
      sigterm: process.listenerCount('SIGTERM'),
      sigint: process.listenerCount('SIGINT'),
    };
    session.on.mockClear();
    session.off.mockClear();

    const { launchObsidian } = await import('../src/harness.js');
    const idx = spawned.length;
    const b = await launchObsidian(makeConfig(tmp, 'b'));
    expect(process.listenerCount('SIGTERM')).toBe(before.sigterm + 1);

    // startRecording() resolves only once frames are FLOWING (plan 066): the
    // origin every measured span is rebased onto is the first frame's clock,
    // not the moment we asked for a screencast.
    const started = b.startRecording();
    await emitScreencastFrame();
    const stats = await started;
    expect(stats?.startedAt).toBeGreaterThan(0);
    expect(stats?.frames).toBe(1);
    // screencast listener attached on the CDP session (plan 003-A)
    expect(session.on).toHaveBeenCalledWith('Page.screencastFrame', expect.any(Function));

    // CORR-05: ffmpeg 'error' has a listener — emitting it logs ✗ instead of
    // becoming an uncaught exception that bypasses record's cleanup.
    const ffmpegProc = spawned.slice(idx).find((p) => p.program === 'ffmpeg');
    expect(ffmpegProc).toBeDefined();
    const errSpy = vi.spyOn(console, 'log');
    ffmpegProc!.handlers['error']?.(new Error('spawn ENOENT'));
    expect(errSpy.mock.calls.some((c) => String(c[0]).includes('✗ ffmpeg failed'))).toBe(true);
    errSpy.mockRestore();

    await b.cleanup();
    expect(session.off).toHaveBeenCalledWith('Page.screencastFrame', expect.any(Function));
    const obsidian = spawned[idx]; // first spawn of this launch
    expect(obsidian.kill).toHaveBeenCalledWith('SIGTERM');
    expect(process.listenerCount('SIGTERM')).toBe(before.sigterm);
    expect(process.listenerCount('SIGINT')).toBe(before.sigint);

    // idempotent second cleanup must not throw or re-register
    await b.cleanup();
    expect(process.listenerCount('SIGTERM')).toBe(before.sigterm);
  });

  it('launch wall-time stays under 3.5s (modal probe, no 3s tax — PERF-06)', () => {
    expect(launchElapsed).toBeGreaterThanOrEqual(0);
    expect(launchElapsed).toBeLessThan(3500);
  });

  it('a hanging CDP endpoint cannot outlive the deadline (httpGet timeout — CORR-14)', async () => {
    h.httpMode = 'hang';
    const { launchObsidian } = await import('../src/harness.js');
    const idx = spawned.length;
    try {
      await expect(launchObsidian(makeConfig(tmp, 'hang', { cdpTimeoutMs: 50 }))).rejects.toThrow(
        /CDP not available/,
      );
      // catch path SIGKILLs the spawn it made
      expect(spawned[idx].kill).toHaveBeenCalledWith('SIGKILL');
    } finally {
      h.httpMode = 'ok';
    }
  });

  it('stopScreencast clears its 10s exit timeout (CORR-11)', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    try {
      const exitListeners: Array<() => void> = [];
      const proc = {
        stdin: { end: vi.fn(), destroyed: false },
        exitCode: null,
        once: vi.fn((ev: string, cb: () => void) => {
          if (ev === 'exit') exitListeners.push(cb);
        }),
      } as never;
      const sess = { send: vi.fn().mockResolvedValue({}) } as never;
      const { stopScreencast } = await import('../src/harness.js');
      const pending = stopScreencast(sess, proc);
      await vi.advanceTimersByTimeAsync(250); // cover the internal sleep(200)
      exitListeners[0](); // exit wins over the timeout
      await pending;
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      clearTimeoutSpy.mockRestore();
    }
  });

  it('modal appearing on the second probe is clicked (poll still catches it)', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    modalProbe.isVisible.mockReset();
    modalProbe.isVisible
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    modalProbe.click.mockClear();
    const m = await launchObsidian(makeConfig(tmp, 'modal'));
    try {
      expect(modalProbe.click).toHaveBeenCalled();
    } finally {
      await m.cleanup(); // release this launch's signal handlers
      modalProbe.isVisible.mockReset();
      modalProbe.isVisible.mockResolvedValue(false);
    }
  });

  it('CDP timeout rejects fast and SIGKILLs the spawn (cdpTimeoutMs seam)', async () => {
    h.httpMode = 'fail';
    const { launchObsidian } = await import('../src/harness.js');
    const idx = spawned.length;
    try {
      await expect(
        launchObsidian(makeConfig(tmp, 'timeout', { cdpTimeoutMs: 50 })),
      ).rejects.toThrow(/CDP not available/);
      const obsidian = spawned[idx];
      expect(obsidian.kill).toHaveBeenCalledWith('SIGKILL');
      // catch path must not leak signal handlers
      expect(process.listenerCount('SIGTERM')).toBe(countsAfter.sigterm);
    } finally {
      h.httpMode = 'ok';
    }
  });

  it('signal handler exits 130 after cleanup (CORR-04)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit-called:${code}`);
    }) as never);
    try {
      const handler = process.listeners('SIGTERM').at(-1);
      expect(handler).toBeDefined();
      await expect((handler as unknown as () => Promise<void>)()).rejects.toThrow(
        'exit-called:130',
      );
      expect(exitSpy).toHaveBeenCalledWith(130);
      expect(errSpy.mock.calls.some((c) => String(c[0]).includes('Interrupted'))).toBe(true);
    } finally {
      exitSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

// Ubuntu 26.04, flatpak Obsidian 1.14.4 (measured 2026-10-11): Obsidian
// restores its own window bounds ~1s into startup, overwriting the
// launch-time setSize. The post-boot pass reads the content bounds back
// through Electron — window.innerWidth/Height cannot verify anything because
// setViewportSize's emulation override reports the emulated viewport.
describe('sizeObsidianWindow', () => {
  function fakePage(readbacks: unknown[]) {
    let i = 0;
    const evaluate = vi.fn(
      async (_fn: unknown, _arg?: unknown) => readbacks[Math.min(i++, readbacks.length - 1)],
    );
    return { page: { evaluate } as never, evaluate };
  }

  it('accepts when the content bounds read back at the requested size', async () => {
    const { sizeObsidianWindow } = await import('../src/harness.js');
    const { page, evaluate } = fakePage([{ width: 1024, height: 640 }]);

    await expect(sizeObsidianWindow(page, 1024, 640)).resolves.toBe(true);
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(typeof evaluate.mock.calls[0][0]).toBe('function');
    expect(evaluate.mock.calls[0][1]).toEqual({ w: 1024, h: 640 });
  });

  it('retries a window-manager refusal and reports false when it never sticks', async () => {
    const { sizeObsidianWindow } = await import('../src/harness.js');
    const { page, evaluate } = fakePage([{ width: 1024, height: 800 }]); // WM keeps its own size

    await expect(sizeObsidianWindow(page, 1024, 640)).resolves.toBe(false);
    expect(evaluate).toHaveBeenCalledTimes(3);
  });

  it('a page with nothing readable still gets the resize request, unverified', async () => {
    const { sizeObsidianWindow } = await import('../src/harness.js');
    const { page, evaluate } = fakePage([null]);

    await expect(sizeObsidianWindow(page, 800, 600)).resolves.toBe(true);
    expect(evaluate).toHaveBeenCalledTimes(1);
  });
});
