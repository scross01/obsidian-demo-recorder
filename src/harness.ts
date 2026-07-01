import { chromium, Browser, Page, CDPSession } from 'playwright';
import { spawn, ChildProcess, execSync } from 'child_process';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { BackgroundConfig, HarnessConfig } from './types.js';
import { createLogger } from './log.js';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function httpGet(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      resolve(res.statusCode ?? 0);
      res.resume();
    });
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
export function startFfmpeg(
  outputPath: string,
  fps: number,
  width: number,
  height: number,
): ChildProcess {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const proc = spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'image2pipe',
      '-framerate', String(fps),
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-vf', `scale=${width}:${height}`,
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
): Promise<void> {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const rawPadding = background.padding ?? 40;
  const pad = typeof rawPadding === 'number'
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
  args.push('-c:v', 'libx264', '-preset', 'ultrafast');

  let filterGraph: string;

  if (hasShadow) {
    const innerSigma = Math.max(2, shadowBlur / 2);
    const outerSigma = shadowBlur * 2;
    const outerAlpha = Math.min(1, shadowOpacity * 0.4);
    const E = Math.ceil(outerSigma * 3);

    // Recording is always [0:v], background image (if any) is [1:v]
    filterGraph = `[0:v]scale=${width}:${height},split[rec][shadow_base]`;
    filterGraph += `;[shadow_base]format=rgba,colorchannelmixer=${shade},pad=iw+${E*2}:ih+${E*2}:${E}:${E}:color=black@0[expanded]`;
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
    proc.stderr?.on('data', (d: Buffer) => { errBuf += d.toString(); });
    proc.on('exit', (code) => {
      if (code === 0) resolve();
      else {
        const cmd = `ffmpeg ${args.join(' ')}`;
        const err = errBuf.trim().split('\n').slice(-5).join('\n');
        reject(new Error(`ffmpeg render exited ${code}\n  Command: ${cmd.slice(0, 300)}...\n  Error: ${err}`));
      }
    });
    proc.on('error', reject);
  });
}

let frameCount = 0;

export async function startScreencast(
  session: CDPSession,
  ffmpeg: ChildProcess,
  fps: number,
  frameDuplication = true,
): Promise<void> {
  frameCount = 0;
  let lastFrameTime: number | null = null;
  let lastFrameBuffer: Buffer | null = null;
  const frameIntervalMs = 1000 / fps;

  session.on('Page.screencastFrame', async (params: any) => {
    const { data, sessionId } = params;
    const pngBuffer = Buffer.from(data, 'base64');
    const now = Date.now();

    if (ffmpeg.stdin && !ffmpeg.stdin.destroyed) {
      if (frameDuplication && lastFrameTime !== null && lastFrameBuffer !== null) {
        const elapsedMs = now - lastFrameTime;
        const expectedFrames = Math.floor(elapsedMs / frameIntervalMs);
        for (let i = 1; i < expectedFrames; i++) {
          ffmpeg.stdin.write(lastFrameBuffer);
          frameCount++;
        }
      }
      ffmpeg.stdin.write(pngBuffer);
      frameCount++;
      lastFrameTime = now;
      lastFrameBuffer = pngBuffer;
    }

    await session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });

  await session.send('Page.startScreencast', {
    format: 'png',
    quality: 100,
    maxWidth: 0,
    maxHeight: 0,
    everyNthFrame: 1,
  });
}

export async function stopScreencast(session: CDPSession, ffmpeg: ChildProcess): Promise<void> {
  await session.send('Page.stopScreencast').catch(() => {});
  await sleep(200);

  if (ffmpeg.stdin && !ffmpeg.stdin.destroyed) {
    ffmpeg.stdin.end();
  }

  await new Promise<void>((resolve) => {
    if (ffmpeg.exitCode !== null) {
      resolve();
      return;
    }
    ffmpeg.once('exit', () => resolve());
    setTimeout(resolve, 10_000);
  });
}

export async function launchObsidian(config: HarnessConfig): Promise<{
  browser: Browser;
  page: Page;
  cleanup: () => Promise<void>;
  startRecording: () => Promise<void>;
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

  try {
    log('normal', '🚀 Launching Obsidian...');
    await waitForCDP(config.cdpPort);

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
    for (let attempt = 0; attempt < 3; attempt++) {
      const trustBtn = page.locator('.modal-button-container button, .modal button', {
        hasText: /trust|enable|done|restricted/i,
      });
      const btnVisible = await trustBtn
        .first()
        .waitFor({ state: 'visible', timeout: 3_000 })
        .then(() => true)
        .catch(() => false);
      if (btnVisible) {
        await trustBtn
          .first()
          .click()
          .catch(() => {});
        await sleep(500);
      } else {
        break;
      }
    }

    await page.waitForSelector('.workspace-leaf', { timeout: 30_000 });

    await page.evaluate(() => {
      document.querySelectorAll('.modal-close-button').forEach((btn) => {
        (btn as HTMLElement).click();
      });
    });
    await sleep(300);

    await page.evaluate(() => {
      const leftSplit = document.querySelector('.workspace-split.mod-left-split');
      if (leftSplit) (leftSplit as HTMLElement).style.display = 'none';
      const ribbon = document.querySelector('.workspace-ribbon');
      if (ribbon) (ribbon as HTMLElement).style.display = 'none';
    });
    await sleep(300);

    cdpSession = await page.context().newCDPSession(page);

    /** Start the screencast + ffmpeg pipeline. */
    const doStartRecording = async () => {
      if (!cdpSession || ffmpegProcess) return; // already started or no session
      ffmpegProcess = startFfmpeg(config.outputPath, config.fps, config.width, config.height);
      await startScreencast(cdpSession, ffmpegProcess, config.fps, config.frameDuplication);
      log(
        'normal',
        `🎬 Screencast started (${config.fps}fps${config.frameDuplication ? ', frame duplication enabled' : ''})`,
      );
      const rel = path.relative(process.cwd(), config.outputPath);
      log('normal', `📁 Output → ${path.isAbsolute(rel) ? rel : `./${rel}`}`);
    };

    if (!config.deferRecording) {
      await doStartRecording();
    }

    log('normal', '✅ Obsidian ready for recording');

    const cleanup = async () => {
      if (cdpSession && ffmpegProcess) {
        log('normal', '⏹  Stopping recording...');
        await stopScreencast(cdpSession, ffmpegProcess);
        cdpSession = null;
        ffmpegProcess = null;
        log('verbose', `📊 Captured ${frameCount} frames`);
      }
      if (browser) {
        await browser.close().catch(() => {});
        browser = null;
      }
      if (obsidianProcess && obsidianProcess.exitCode === null) {
        await new Promise<void>((resolve) => {
          const proc = obsidianProcess!;
          proc.once('exit', () => resolve());
          proc.kill('SIGTERM');
          setTimeout(() => {
            proc.kill('SIGKILL');
            resolve();
          }, 5_000);
        });
      }
      await killObsidianOnCDP(config.cdpPort);
    };

    const handleSignal = async () => {
      await cleanup();
      process.exit(0);
    };
    process.on('SIGTERM', handleSignal);
    process.on('SIGINT', handleSignal);

    return { browser, page, cleanup, startRecording: doStartRecording };
  } catch (err) {
    if (cdpSession && ffmpegProcess) {
      await stopScreencast(cdpSession, ffmpegProcess).catch(() => {});
    }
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
