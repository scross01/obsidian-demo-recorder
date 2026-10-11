import { chromium, Browser, Page, CDPSession } from 'playwright';
import { spawn, ChildProcess, execSync } from 'child_process';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { BackgroundConfig, HarnessConfig } from './types.js';
import { createLogger } from './log.js';
import { resetRestrictedMode } from './obsidian-setup.js';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function httpGet(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      resolve(res.statusCode ?? 0);
      res.resume();
    });
    // Black-holing listeners must not hang the deadline loops (plan 016).
    req.setTimeout(2_000, () => req.destroy(new Error('CDP probe timeout')));
    req.on('error', reject);
    req.end();
  });
}

async function waitForCDP(port: number, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const status = await httpGet(`http://127.0.0.1:${port}/json/version`);
      if (status === 200) return;
    } catch {
      /* no-op */
    }
    await sleep(500);
  }
  throw new Error(`Obsidian CDP not available after ${timeoutMs}ms`);
}

async function killObsidianOnCDP(port: number): Promise<void> {
  try {
    const pid = execSync(`lsof -ti tcp:${port} -sTCP:LISTEN`, {
      encoding: 'utf8',
    }).trim();
    if (pid) {
      try {
        process.kill(Number(pid), 'SIGTERM');
      } catch {
        /* no-op */
      }
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        try {
          const status = await httpGet(`http://127.0.0.1:${port}/json/version`);
          if (status !== 200) break;
        } catch {
          break; /* no-op */
        }
        await sleep(200);
      }
    }
  } catch {
    /* no-op */
  }
}

/** Capture CDP screencast frames to a raw MP4 (no background, just scale). */
/** Optional libx264 encode settings (PERF-04). Defaults preserve historical output. */
export interface EncodeOptions {
  crf?: number;
  preset?: string;
}

export function startFfmpeg(
  outputPath: string,
  fps: number,
  width: number,
  height: number,
  encode?: EncodeOptions,
): ChildProcess {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const proc = spawn(
    'ffmpeg',
    [
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-c:v',
      'libx264',
      '-preset',
      encode?.preset ?? 'ultrafast',
      '-crf',
      String(encode?.crf ?? 23),
      '-pix_fmt',
      'yuv420p',
      '-vf',
      `scale=${width}:${height}`,
      outputPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );

  proc.stderr?.on('data', (data: Buffer) => {
    const msg = data.toString();
    if (msg.includes('Error') || msg.includes('error')) {
      console.error('[ffmpeg]', msg.trim().split('\n').pop());
    }
  });

  return proc;
}

/** Re-render a raw MP4 with desktop background + drop shadow. */
export function renderWithBackground(
  inputPath: string,
  outputPath: string,
  fps: number,
  width: number,
  height: number,
  background: BackgroundConfig,
  encode?: EncodeOptions,
): Promise<void> {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const rawPadding = background.padding ?? 40;
  const pad =
    typeof rawPadding === 'number'
      ? { top: rawPadding, bottom: rawPadding, left: rawPadding, right: rawPadding }
      : rawPadding;
  const outW = width + pad.left + pad.right;
  const outH = height + pad.top + pad.bottom;
  const hasShadow = background.shadow !== false;
  const shadowBlur = background.shadowBlur ?? 12;
  const shadowOpacity = background.shadowOpacity ?? 0.45;
  const offsetX = background.shadowOffsetX ?? 6;
  const offsetY = background.shadowOffsetY ?? 6;
  const padX = pad.left;
  const padY = pad.top;
  const shade = `rr=0:rg=0:rb=0:ra=0:gr=0:gg=0:gb=0:ga=0:br=0:bg=0:bb=0:ba=0:ar=0:ag=0:ab=0:aa=${shadowOpacity}`;

  const args: string[] = ['-y'];
  const useImage = !!background.imagePath;
  const bgColor = background.color!;

  if (useImage) {
    args.push('-i', inputPath, '-i', background.imagePath!);
  } else {
    args.push('-i', inputPath);
  }
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    encode?.preset ?? 'ultrafast',
    '-crf',
    String(encode?.crf ?? 23),
  );

  let filterGraph: string;

  if (hasShadow) {
    const innerSigma = Math.max(2, shadowBlur / 2);
    const outerSigma = shadowBlur * 2;
    const outerAlpha = Math.min(1, shadowOpacity * 0.4);
    const E = Math.ceil(outerSigma * 3);

    // Recording is always [0:v], background image (if any) is [1:v]
    filterGraph = `[0:v]scale=${width}:${height},split[rec][shadow_base]`;
    filterGraph += `;[shadow_base]format=rgba,colorchannelmixer=${shade},pad=iw+${E * 2}:ih+${E * 2}:${E}:${E}:color=black@0[expanded]`;
    filterGraph += `;[expanded]split[inner][outer]`;
    filterGraph += `;[inner]gblur=sigma=${innerSigma}[shadow_inner]`;
    filterGraph += `;[outer]colorchannelmixer=aa=${outerAlpha},gblur=sigma=${outerSigma}[shadow_outer]`;

    if (useImage) {
      filterGraph += `;[1:v]scale=${outW}:${outH}[bg]`;
      filterGraph += `;[bg][shadow_outer]overlay=${padX + offsetX - E}:${padY + offsetY - E}[with_outer]`;
    } else {
      filterGraph = `color=c=${bgColor}:s=${outW}x${outH}:r=${fps}[bg];` + filterGraph;
      filterGraph += `;[bg][shadow_outer]overlay=${padX + offsetX - E}:${padY + offsetY - E}:shortest=1[with_outer]`;
    }
    filterGraph += `;[with_outer][shadow_inner]overlay=${padX + offsetX - E}:${padY + offsetY - E}[with_inner]`;
    filterGraph += `;[with_inner][rec]overlay=${padX}:${padY},format=yuv420p`;
  } else if (useImage) {
    filterGraph = `[0:v]scale=${width}:${height}[rec]`;
    filterGraph += `;[1:v]scale=${outW}:${outH}[bg]`;
    filterGraph += `;[bg][rec]overlay=${padX}:${padY},format=yuv420p`;
  } else {
    filterGraph = `color=c=${bgColor}:s=${outW}x${outH}:r=${fps}[bg]`;
    filterGraph += `;[0:v]scale=${width}:${height}[rec]`;
    filterGraph += `;[bg][rec]overlay=${padX}:${padY}:shortest=1,format=yuv420p`;
  }

  args.push('-filter_complex', filterGraph);
  args.push(outputPath);

  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errBuf = '';
    proc.stderr?.on('data', (d: Buffer) => {
      errBuf += d.toString();
    });
    proc.on('exit', (code) => {
      if (code === 0) resolve();
      else {
        const cmd = `ffmpeg ${args.join(' ')}`;
        const err = errBuf.trim().split('\n').slice(-5).join('\n');
        reject(
          new Error(
            `ffmpeg render exited ${code}\n  Command: ${cmd.slice(0, 300)}...\n  Error: ${err}`,
          ),
        );
      }
    });
    proc.on('error', reject);
  });
}

export interface ScreencastHandle {
  getFrameCount(): number;
  stats(): CaptureStats;
  /**
   * Resolves with the first frame's wall-clock time once it has been written —
   * the video's true t=0. Rejects if no frame arrives within `timeoutMs`,
   * because a recording that never captured a frame is not a recording.
   */
  firstFrame(timeoutMs?: number): Promise<number>;
  /**
   * Write the frames owed since the last one — the tail. Called at stop: the
   * gap between the final frame and closing the pipe is real elapsed time, and
   * leaving it out shortens the video against every timestamp in it.
   */
  flushTail(): void;
  detach(): void;
}

/**
 * What the capture actually covered, in the terms the timing sidecar needs.
 *
 * The video's timeline is a frame COUNT at a nominal rate (image2pipe reads
 * each frame as 1/fps), so it only agrees with the wall clock because
 * catch-up duplication fills every gap. These numbers are what make the two
 * clocks comparable — and what makes a failure to compare them visible
 * instead of silent.
 */
export interface CaptureStats {
  /** Wall-clock ms of the first frame written — video t=0. Set once it lands. */
  startedAt: number | null;
  /** Wall-clock ms the capture ended. Set by stopScreencast, after the tail. */
  endedAt: number | null;
  /** Frames written to ffmpeg, catch-up duplicates included. */
  frames: number;
  /**
   * Outstanding frame DEBT — wall-clock time the video does not (yet)
   * contain: frames PERF-05's 2 s clamp refused to send in one burst, plus
   * frames skipped while ffmpeg's stdin was backpressured. Repaid gradually
   * (≤ 1 frame per arriving frame) and in full by flushTail(), so on a healthy
   * run this is 0 by the time the sidecar is written. Non-zero means the
   * video is genuinely short by this many frames.
   */
  clampLostFrames: number;
}

/**
 * PNG IHDR dimensions, or null when the buffer is not a PNG (the tests feed
 * stub frames; the aspect guard must never throw inside the frame handler).
 */
function pngFrameSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

export async function startScreencast(
  session: CDPSession,
  ffmpeg: ChildProcess,
  fps: number,
  frameDuplication = true,
  /**
   * The video's output size. When given, the first frame's aspect ratio is
   * checked against it — the encode is a forced scale, so a frame whose
   * aspect differs stretches the entire recording (Ubuntu26.04 findings).
   */
  expected?: { width: number; height: number },
): Promise<ScreencastHandle> {
  let frameCount = 0;
  let lastFrameTime: number | null = null;
  let lastFrameBuffer: Buffer | null = null;
  let firstFrameAt: number | null = null;
  let endedAt: number | null = null;
  /** Frames owed back to the video; see CaptureStats#clampLostFrames. */
  let frameDebt = 0;
  /** Fractional frame carried between gaps, so rounding is unbiased (see owedFrames). */
  let frameCarry = 0;
  const frameIntervalMs = 1000 / fps;
  // Backpressure: when ffmpeg's stdin buffers up (write returns false), stop
  // duplicating until 'drain'. The NEW frame is still written — dropping it
  // would be worse — but catch-up duplicates wait.
  let stdinReady = true;
  if (ffmpeg.stdin) {
    ffmpeg.stdin.on('drain', () => {
      stdinReady = true;
    });
  }

  let settleFirstFrame: ((at: number) => void) | null = null;
  let settleFirstFrameError: ((err: Error) => void) | null = null;
  /** Set when the first frame's aspect ratio contradicts the output size. */
  let frameError: Error | null = null;
  const firstFramePromise = new Promise<number>((resolve, reject) => {
    settleFirstFrame = resolve;
    settleFirstFrameError = reject;
  });
  // firstFrame() is the only consumer; keep the rejection "handled" so a
  // caller that never awaits (preview-style flows) cannot trip an unhandled
  // rejection — awaiting it later still rejects.
  firstFramePromise.catch(() => {});

  const writeFrame = (buffer: Buffer): void => {
    if (!ffmpeg.stdin || ffmpeg.stdin.destroyed) return;
    if (!ffmpeg.stdin.write(buffer)) stdinReady = false;
    frameCount++;
  };

  /**
   * Frames owed between the last frame and `atMs`, clamped, with anything the
   * clamp dropped counted rather than forgotten.
   *
   * Round the SCHEDULE, not each gap: `frameCarry` holds the fractional frame
   * left over (Bresenham-style), so the frame count converges on the exact
   * wall clock no matter how the gaps fall. Plain per-gap rounding is NOT the
   * coin flip it looks like — typed demos deliver frames at keystroke cadence
   * (50–55 ms ≈ 1.5–1.65 frames at 30 fps), where it rounds up nearly every
   * time. Measured 2026-10-10: once the clamp debt was repaid, per-gap
   * rounding alone left the video 783 ms LONGER than its own captureMs; the
   * carry bounds the running error to ±1 frame.
   */
  const owedFrames = (atMs: number): number => {
    if (!frameDuplication || lastFrameTime === null || lastFrameBuffer === null) return 0;
    const exact = (atMs - lastFrameTime) / frameIntervalMs + frameCarry;
    const expected = Math.round(exact);
    frameCarry = exact - expected;
    // PERF-05: clamp catch-up duplicates to 2 s of frames (fps * 2). After a
    // stall, an unbounded synchronous write burst delays the screencast ack;
    // Chromium then throttles the screencast and frames stutter or drop
    // entirely. Losing far-past duplicates is the lesser cost — recording
    // quality is the product. Do NOT remove the clamp. But the clamp bounds
    // BURSTS, not totals: what it refuses is owed back, accruing as frame
    // debt that later frames repay at ≤ 1 frame each (and the tail flush
    // pays in full) — otherwise a single `wait 2000` would silently shorten
    // the video and shift every marker after it.
    const capped = Math.min(expected, fps * 2);
    if (expected > capped) frameDebt += expected - capped;
    return capped;
  };

  const onFrame = async (params: any) => {
    const { data, sessionId } = params;
    const pngBuffer = Buffer.from(data, 'base64');
    const now = Date.now();

    if (ffmpeg.stdin && !ffmpeg.stdin.destroyed) {
      // Account the gap exactly once per arriving frame (rounding carry, clamp
      // accrual). Duplication mode OWNS the frame schedule; control mode
      // writes every real frame and never accounts.
      const carriedDebt = frameDebt; // debt in from EARLIER frames only — this
      // event's own accrual must never be repaid by this same event, or the
      // clamp's count would under-report the stall that just happened.
      const expectedFrames = frameDuplication ? owedFrames(now) : 0;
      // Sub-frame gap: absorb rather than write. image2pipe cannot represent
      // less than one frame of time, so a CDP burst (two frames a few ms
      // apart) would otherwise cost an unaccounted frame — the video ends up
      // LONGER than the captureMs it claims. The CONTENT still advances (a
      // burst can carry the moment something appears, and the next write —
      // catch-up or the tail — must show it), but the clock does not.
      const absorb =
        frameDuplication &&
        expectedFrames === 0 &&
        lastFrameTime !== null &&
        lastFrameBuffer !== null;
      if (!absorb) {
        if (stdinReady) {
          // Repay ONE frame of debt first — carried-in debt only, never debt
          // accrued by this event (so the event that hits the clamp still
          // reports the full loss), and never more than one frame (so a
          // single event stays within the PERF-05 burst budget).
          if (carriedDebt > 0 && lastFrameBuffer !== null) {
            writeFrame(lastFrameBuffer);
            frameDebt--;
          }
          for (let i = 1; i < expectedFrames; i++) {
            writeFrame(lastFrameBuffer!);
          }
        } else if (frameDuplication) {
          // Backpressured: the gap is still accounted (rounding carry, clamp
          // excess) but not written — those frames are owed, not forgotten.
          // One of them is the new frame written below.
          frameDebt += Math.max(0, expectedFrames - 1);
        }
        // Always write the new frame, even when backpressured.
        writeFrame(pngBuffer);
        lastFrameTime = now;
      }
      lastFrameBuffer = pngBuffer;
      if (firstFrameAt === null && frameError === null) {
        // Aspect guard: the video is a forced scale of every frame to
        // `expected`, so a frame whose aspect ratio differs stretches the
        // whole recording. HiDPI rounding is fractions of a percent
        // (1024x640 at 1.333 → 1366x854 = 0.03%), so anything past the
        // tolerance is a real window/render mismatch — fail loudly rather
        // than ship a squashed demo (PRODUCT principle 3).
        const frameSize = pngFrameSize(pngBuffer);
        const target = expected && expected.width > 0 && expected.height > 0 ? expected : null;
        const mismatched =
          target &&
          frameSize &&
          Math.abs(frameSize.width / frameSize.height - target.width / target.height) /
            (target.width / target.height) >
            0.02;
        if (mismatched && target && frameSize) {
          frameError = new Error(
            `Screencast frames are ${frameSize.width}x${frameSize.height} but the recording ` +
              `is ${target.width}x${target.height} — scaling would distort the video. ` +
              'The Obsidian window did not match the recording size (a window-manager size ' +
              'limit or a display-scale mismatch). Resize the Obsidian window to the recording ' +
              'size, then record again.',
          );
          settleFirstFrameError?.(frameError);
        } else {
          firstFrameAt = now;
          settleFirstFrame?.(now);
        }
      }
    }

    // Ack stays AFTER synchronous processing (current position): acking first
    // would let the next frame event interleave at the await boundary and
    // write frames out of order. The clamp keeps post-processing O(fps), so
    // ack latency stays bounded.
    await session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  };

  session.on('Page.screencastFrame', onFrame);

  await session.send('Page.startScreencast', {
    format: 'png',
    quality: 100,
    maxWidth: 0,
    maxHeight: 0,
    everyNthFrame: 1,
  });

  const stats = (): CaptureStats => ({
    startedAt: firstFrameAt,
    endedAt,
    frames: frameCount,
    clampLostFrames: frameDebt,
  });

  return {
    getFrameCount: () => frameCount,

    // A fresh snapshot each call: the sidecar is written after cleanup, so it
    // must see `endedAt`, which only exists once the tail has been flushed.
    stats,

    firstFrame: (timeoutMs = 3_000) => {
      if (frameError) return Promise.reject(frameError);
      if (firstFrameAt !== null) return Promise.resolve(firstFrameAt);
      return new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new Error(
              `Obsidian sent no screencast frame within ${timeoutMs}ms — ` +
                'the capture never started. Check that the window is visible ' +
                'and not minimised, then record again.',
            ),
          );
        }, timeoutMs);
        firstFramePromise.then(
          (at) => {
            clearTimeout(timer);
            resolve(at);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          },
        );
      });
    },

    // The tail flush IS the end of the capture: it pays for every frame owed
    // since the last one, and the instant it does is the instant the video
    // stops covering time.
    flushTail: () => {
      const now = Date.now();
      if (lastFrameBuffer !== null) {
        const owed = owedFrames(now); // may accrue this final gap's clamp excess
        for (let i = 0; i < owed; i++) writeFrame(lastFrameBuffer);
        // Pay ALL outstanding debt here and only here: the capture is over,
        // the screencast is stopped and no ack is waiting on us, so the
        // PERF-05 burst concern does not apply to the tail. This is what
        // makes the video's length match captureMs instead of coming up
        // short by whatever a long static hold cost.
        for (let i = 0; i < frameDebt; i++) writeFrame(lastFrameBuffer);
        frameDebt = 0;
      }
      lastFrameTime = now;
      endedAt = now;
    },

    detach: () => session.off('Page.screencastFrame', onFrame),
  };
}

export async function stopScreencast(
  session: CDPSession,
  ffmpeg: ChildProcess,
  handle?: ScreencastHandle,
): Promise<void> {
  await session.send('Page.stopScreencast').catch(() => {});
  await sleep(200);

  // Frames may still be in flight above; pay for the tail before the pipe
  // closes, or the video comes up short by however long this last gap was.
  handle?.flushTail();

  if (ffmpeg.stdin && !ffmpeg.stdin.destroyed) {
    ffmpeg.stdin.end();
  }

  await new Promise<void>((resolve) => {
    if (ffmpeg.exitCode !== null) {
      resolve();
      return;
    }
    const timeoutId = setTimeout(resolve, 10_000);
    ffmpeg.once('exit', () => {
      clearTimeout(timeoutId);
      resolve();
    });
  });
}

/**
 * Size the Obsidian window's CONTENT area to exactly `width` x `height` and
 * read the result back from Electron. Resolves `true` when the size is
 * verified (or when there is nothing to verify against), `false` when the
 * window manager refused.
 *
 * Why a second sizing pass exists (measured on Ubuntu 26.04, flatpak
 * Obsidian 1.14.4, 2026-10-11): Obsidian restores its own window bounds ~1 s
 * into startup, overwriting the launch-time setSize with its default
 * 1024x800 — the window then opens at the wrong height while the screencast
 * keeps capturing. Re-applying after the app has booted sticks. The readback
 * MUST come from `getCurrentWindow().getContentBounds()`:
 * `window.innerWidth/innerHeight` report the setViewportSize emulation
 * override, not the real window, so they always "look right".
 */
export async function sizeObsidianWindow(
  page: Page,
  width: number,
  height: number,
  attempts = 3,
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const readback = await page.evaluate(
      ({ w, h }) => {
        try {
          const remote = (window as any).require('electron')?.remote;
          const currentWindow = remote?.getCurrentWindow?.();
          if (currentWindow?.setSize) {
            currentWindow.setSize(w, h);
            currentWindow.setPosition(100, 100);
          } else {
            window.resizeTo(w, h);
          }
          const bounds = currentWindow?.getContentBounds?.();
          if (!bounds?.width || !bounds?.height) return null;
          return { width: bounds.width, height: bounds.height };
        } catch {
          window.resizeTo(w, h);
          return null;
        }
      },
      { w: width, h: height },
    );
    // No Electron remote (or no readable bounds): the request was still
    // issued — accept it rather than brick the launch. Only a READABLE
    // mismatch retries.
    if (!readback || typeof readback !== 'object' || !('width' in readback)) return true;
    const { width: gotW, height: gotH } = readback as { width: number; height: number };
    if (Math.abs(gotW - width) <= 2 && Math.abs(gotH - height) <= 2) return true;
    if (attempt < attempts - 1) await sleep(250);
  }
  return false;
}

export async function launchObsidian(config: HarnessConfig): Promise<{
  browser: Browser;
  page: Page;
  cleanup: () => Promise<void>;
  /** Resolves with the capture's stats once frames are flowing; null when the
   *  pipeline was already running. Final stats (with `endedAt`) are available
   *  from `getCaptureStats()` after cleanup. */
  startRecording: () => Promise<CaptureStats | null>;
  getCaptureStats: () => CaptureStats | null;
}> {
  const log = createLogger(config.logLevel ?? 'normal');

  await killObsidianOnCDP(config.cdpPort);
  fs.mkdirSync(config.userDataDir, { recursive: true });

  const registry = {
    vaults: { 'odr-vault': { path: config.vaultDir, ts: Date.now(), open: true } },
    vaultTrust: { 'odr-vault': true },
    cli: true,
    frame: 'hidden',
  };
  fs.writeFileSync(path.join(config.userDataDir, 'obsidian.json'), JSON.stringify(registry));

  const commandParts = (config.obsidianCommand?.trim() ?? '').split(/\s+/);
  async function resolveObsidianArgs(): Promise<[string, ...string[]]> {
    if (config.obsidianPath) return [config.obsidianPath];
    if (process.env.OBSIDIAN_PATH) return [process.env.OBSIDIAN_PATH];
    if (process.platform === 'darwin') {
      return ['/Applications/Obsidian.app/Contents/MacOS/Obsidian'];
    }
    // Check for Flatpak install
    const { execSync } = await import('child_process');
    try {
      execSync('flatpak info md.obsidian.Obsidian', { stdio: 'ignore' });
      return ['flatpak', 'run', 'md.obsidian.Obsidian'];
    } catch {
      // fall through
    }
    return ['obsidian'];
  }

  const launchArgs =
    commandParts.length > 0 && commandParts[0] ? commandParts : await resolveObsidianArgs();
  const [program, ...prefixArgs] = launchArgs;

  const obsidianProcess = spawn(
    program,
    [
      ...prefixArgs,
      `--user-data-dir=${config.userDataDir}`,
      `--remote-debugging-port=${config.cdpPort}`,
      config.vaultDir,
    ],
    { detached: false, stdio: 'ignore' },
  );

  let cdpSession: CDPSession | null = null;
  let ffmpegProcess: ChildProcess | null = null;
  let browser: Browser | null = null;
  let screencast: ScreencastHandle | null = null;
  let captureStats: CaptureStats | null = null;

  // Closure helper: TypeScript cannot narrow captured `let` bindings inside
  // nested functions, so the catch path can safely detach from any state.
  const detachScreencast = () => {
    screencast?.detach();
    screencast = null;
  };

  try {
    log('normal', '▸ Launching Obsidian...');
    await waitForCDP(config.cdpPort, config.cdpTimeoutMs ?? 60_000);

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${config.cdpPort}`);
    const contexts = browser.contexts();
    // Wait for Electron to create its main window — don't try newPage()
    // because Electron's CDP doesn't support Target.createTarget.
    let page = contexts[0]?.pages()[0];
    if (!page) {
      const deadline = Date.now() + 15_000;
      while (!page && Date.now() < deadline) {
        await sleep(500);
        page = contexts[0]?.pages()[0];
      }
      if (!page) throw new Error('Obsidian did not create a window within 15s');
    }

    await page.setViewportSize({ width: config.width, height: config.height });
    // Exit restricted mode (app.plugins.setEnable(true)) so community
    // plugins load — the trust dialog that would normally do this never
    // appears because vaultTrust is pre-written to the launch config.
    await resetRestrictedMode(page);
    await page.evaluate(
      ({ w, h }) => {
        try {
          const remote = (window as any).require('electron')?.remote;
          if (remote?.getCurrentWindow) {
            remote.getCurrentWindow().setSize(w, h);
            remote.getCurrentWindow().setPosition(100, 100);
          } else {
            window.resizeTo(w, h);
          }
        } catch {
          window.resizeTo(w, h);
        }
      },
      { w: config.width, h: config.height },
    );
    await sleep(1_000);

    // Dismiss any startup modals: trust dialog, restricted mode, release notes, etc.
    // Obsidian may show "Trust author and enable plugins" or "Restricted mode" dialogs
    // that block community plugin access until dismissed.
    // Probe with isVisible instead of a 3s waitFor timeout — the no-modal case
    // (common) must not pay 3000ms (plan 016, PERF-06).
    const trustBtn = page.locator('.modal-button-container button, .modal button', {
      hasText: /trust|enable|done|restricted/i,
    });
    for (let attempt = 0; attempt < 6; attempt++) {
      const btnVisible = await trustBtn
        .first()
        .isVisible()
        .catch(() => false);
      if (btnVisible) {
        await trustBtn
          .first()
          .click()
          .catch(() => {});
        await sleep(500);
      } else if (attempt >= 1) {
        break; // confirmed absent on the second probe
      } else {
        await sleep(50);
      }
    }

    await page.waitForSelector('.workspace-leaf', { timeout: 30_000 });

    await page.evaluate(() => {
      document.querySelectorAll('.modal-close-button').forEach((btn) => {
        (btn as HTMLElement).click();
      });
    });
    await sleep(300);

    // Obsidian re-applies its own window bounds during startup (on Ubuntu the
    // launch-time setSize above is overwritten back to 1024x800 ~1 s after
    // spawn). Size the window AGAIN now that boot has settled — an off-height
    // window means every captured frame's aspect is wrong — and say so loudly
    // if the window manager refuses the size.
    const windowSized = await sizeObsidianWindow(page, config.width, config.height);
    if (!windowSized) {
      log(
        'normal',
        `! Obsidian would not settle at ${config.width}x${config.height} — ` +
          'the window manager is overriding the window size; the recording may be distorted',
      );
    }

    // NOTE: layout (left/right split, ribbon, status bar) is owned by
    // record.ts's setup-driven reset — do NOT hide the left split here;
    // an unconditional display:none silently overrode `hideLeftSidebar: false`
    // and made sidebar-targeted mouse moves unresolvable (surfaced by the
    // CORR-05 fail-fast during plan 006's real-world verification).

    cdpSession = await page.context().newCDPSession(page);

    /** Start the screencast + ffmpeg pipeline. */
    const doStartRecording = async (): Promise<CaptureStats | null> => {
      if (!cdpSession || ffmpegProcess) return null; // already started or no session
      ffmpegProcess = startFfmpeg(config.outputPath, config.fps, config.width, config.height, {
        crf: config.crf,
        preset: config.preset,
      });
      // Without these listeners, ENOENT (ffmpeg missing) and mid-capture
      // EPIPE surface as uncaught exceptions that bypass record's catch
      // and leak Obsidian/temp dirs (plan 016, CORR-05).
      ffmpegProcess.once('error', (e) => {
        log('normal', `✗ ffmpeg failed: ${(e as Error).message}`);
      });
      ffmpegProcess.stdin?.on('error', () => {
        // Capture pipeline died mid-write; cleanup path handles teardown.
      });
      screencast = await startScreencast(
        cdpSession,
        ffmpegProcess,
        config.fps,
        config.frameDuplication,
        { width: config.width, height: config.height },
      );
      // "Recording has started" means frames are FLOWING, not that we asked.
      // The first frame's wall clock is the video's real t=0 — stamping any
      // earlier would charge the video for time it never captured.
      await screencast.firstFrame();
      log(
        'normal',
        `▸ Screencast started (${config.fps}fps${config.frameDuplication ? ', frame duplication enabled' : ''})`,
      );
      const rel = path.relative(process.cwd(), config.outputPath);
      log('normal', `▸ Output → ${path.isAbsolute(rel) ? rel : `./${rel}`}`);
      return screencast.stats();
    };

    log('normal', '✓ Obsidian ready for recording');

    const cleanup = async () => {
      if (cdpSession && ffmpegProcess) {
        log('normal', '▸ Stopping recording...');
        await stopScreencast(cdpSession, ffmpegProcess, screencast ?? undefined);
        if (screencast) {
          const stats = screencast.stats();
          log('verbose', `▸ Captured ${stats.frames} frames`);
          // Catch-up the clamp refused is the one honest measure of time the
          // recording does not contain — say so rather than let the video look
          // like the capture did not happen.
          if (stats.clampLostFrames > 0) {
            log(
              'normal',
              `▸ Catch-up clamp dropped ~${(stats.clampLostFrames / config.fps).toFixed(1)}s of frames`,
            );
          }
          captureStats = stats;
          screencast.detach();
          screencast = null;
        }
        cdpSession = null;
        ffmpegProcess = null;
      }
      if (browser) {
        await browser.close().catch(() => {});
        browser = null;
      }
      if (obsidianProcess && obsidianProcess.exitCode === null) {
        await new Promise<void>((resolve) => {
          const proc = obsidianProcess!;
          const killTimer = setTimeout(() => {
            proc.kill('SIGKILL');
            resolve();
          }, 5_000);
          proc.once('exit', () => {
            clearTimeout(killTimer);
            resolve();
          });
          proc.kill('SIGTERM');
        });
      }
      await killObsidianOnCDP(config.cdpPort);
      process.off('SIGTERM', handleSignal);
      process.off('SIGINT', handleSignal);
    };

    const handleSignal = async () => {
      console.error('! Interrupted — cleaning up');
      await cleanup();
      await config.onInterrupt?.();
      process.exit(130);
    };
    process.on('SIGTERM', handleSignal);
    process.on('SIGINT', handleSignal);

    return {
      browser,
      page,
      cleanup,
      startRecording: doStartRecording,
      getCaptureStats: () => captureStats,
    };
  } catch (err) {
    if (cdpSession && ffmpegProcess) {
      await stopScreencast(cdpSession, ffmpegProcess).catch(() => {});
    }
    detachScreencast();
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (obsidianProcess && obsidianProcess.exitCode === null) {
      obsidianProcess.kill('SIGKILL');
    }
    await killObsidianOnCDP(config.cdpPort);
    throw err;
  }
}
