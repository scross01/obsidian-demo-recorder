import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { artifactFreshness } from '../src/commands/record.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

vi.mock('../src/harness.js', () => ({
  launchObsidian: vi.fn(),
  renderWithBackground: vi.fn(),
}));
vi.mock('../src/commands/load-script.js', () => ({
  loadScript: vi.fn(),
}));
vi.mock('../src/vault.js', () => ({
  setupVault: vi.fn(),
  installPlugin: vi.fn(),
  registerPlugin: vi.fn(),
  // Plan 085 rev: community theme NAMES install from GitHub at setup time
  // (the 1.13 settings window is invisible to Playwright).
  installCommunityTheme: vi.fn(),
  // Plan 095: community plugins install the same way, by id OR name; returns
  // the canonical index id so verify uses the real key. The mock echoes the
  // input (id-typed entries resolve to themselves).
  installCommunityPlugin: vi.fn((_dir: string, idOrName: string) => Promise.resolve(idOrName)),
}));
vi.mock('../src/commands/plugin-settings.js', () => ({
  applyPluginSettings: vi.fn(),
}));

const runnerInstance = {
  init: vi.fn(),
  displayTitleCard: vi.fn(),
  waitForTitleCard: vi.fn(),
  runScene: vi.fn(),
  showEndCard: vi.fn(),
  // Plan 061: record.run declares the capture clock origin (video t=0) right
  // after startRecording() and then hands the runner's measured spans to
  // writeTimelineSidecar.
  markCaptureStart: vi.fn(),
  timings: [] as Array<{
    kind: 'scene' | 'action';
    sceneIndex: number;
    actionIndex: number;
    type?: string;
    startMs: number;
    endMs: number;
  }>,
  // Plan 032: record.run reads runner.captures after a successful run — the
  // mock world starts with nothing captured (video-only runs write no manifest).
  captures: [] as Array<{
    id: string | null;
    name: string;
    file: string;
    format: 'png' | 'webp' | 'jpeg';
    width: number;
    height: number;
    density: number;
    clipSelector: string | null;
  }>,
};

// Plan 030: stills tests flip this flag so record.run drives the REAL
// SceneRunner (its page mock writes real PNG bytes via page.screenshot).
const runnerControl = vi.hoisted(() => ({ useRealRunner: false }));

vi.mock('../src/runner.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runner.js')>();
  return {
    SceneRunner: vi.fn((page: unknown, config: unknown) =>
      runnerControl.useRealRunner
        ? new actual.SceneRunner(page as never, config as never)
        : runnerInstance,
    ),
  };
});

type OptOverrides = Record<string, unknown>;

describe('artifact freshness (plan 088)', () => {
  it('flags the final video stale when raw capture is meaningfully newer', () => {
    expect(artifactFreshness(15_001, 5_000)).toBe('stale');
  });

  it('fresh when output is newer or within the render tolerance', () => {
    expect(artifactFreshness(5_000, 10_000)).toBe('fresh'); // normal render ordering
    expect(artifactFreshness(10_000, 5_000)).toBe('fresh'); // exactly at tolerance, not over
  });
});

describe('record.run orchestration (TEST-02)', () => {
  let tmpDir: string;
  let scriptPath: string;
  let outputDir: string;
  let page: {
    evaluate: ReturnType<typeof vi.fn>;
    waitForTimeout: ReturnType<typeof vi.fn>;
    waitForSelector: ReturnType<typeof vi.fn>;
    screenshot: ReturnType<typeof vi.fn>;
    viewportSize: ReturnType<typeof vi.fn>;
    context: ReturnType<typeof vi.fn>;
  };
  let launchResult: {
    browser: unknown;
    page: typeof page;
    cleanup: ReturnType<typeof vi.fn>;
    startRecording: ReturnType<typeof vi.fn>;
  };
  let runRecord: (opts?: OptOverrides) => Promise<void>;

  const scriptObj = () => ({
    id: 'rec-test',
    title: 'Record Test',
    format: 'mp4',
    width: 1024,
    height: 640,
    fps: 30,
    scenes: [{ id: 's1', name: 'scene one', actions: [] }],
  });

  const baseOpts = (): OptOverrides => ({
    fps: '30',
    resolution: '1024x640',
    outputDir,
    logLevel: 'normal',
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    runnerControl.useRealRunner = false;
    runnerInstance.captures = [];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-record-'));
    scriptPath = path.join(tmpDir, 'demo.ts');
    fs.writeFileSync(scriptPath, '// v1 content that the real fs will hash\n');
    outputDir = path.join(tmpDir, 'out');
    fs.mkdirSync(outputDir, { recursive: true });

    page = {
      evaluate: vi.fn().mockResolvedValue([]),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      waitForSelector: vi.fn().mockResolvedValue(null),
      screenshot: vi.fn().mockResolvedValue(undefined),
      // plan 031: clip math needs the viewport (harness sets it at launch)
      viewportSize: vi.fn().mockReturnValue({ width: 1024, height: 640 }),
      context: vi.fn().mockReturnValue({
        newCDPSession: vi.fn().mockResolvedValue({ send: vi.fn().mockResolvedValue(undefined) }),
      }),
    };
    launchResult = {
      browser: { close: vi.fn() },
      page,
      cleanup: vi.fn().mockResolvedValue(undefined),
      startRecording: vi.fn().mockResolvedValue(undefined),
    };

    const { launchObsidian } = await import('../src/harness.js');
    vi.mocked(launchObsidian).mockResolvedValue(launchResult as never);
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(scriptObj() as never);

    const record = await import('../src/commands/record.js');
    runRecord = (opts = {}) => record.run(scriptPath, { ...baseOpts(), ...opts });
  });

  afterEach(() => {
    process.exitCode = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const rawPath = () => path.join(outputDir, 'demo.raw.mp4');
  const outPath = () => path.join(outputDir, 'demo.mp4');
  const recCache = () => path.join(outputDir, '.cache-recording-hash');
  const renderCache = () => path.join(outputDir, '.cache-render-hash');
  const stillsCache = () => path.join(outputDir, '.cache-stills-hash');

  it('cache miss → full run writes caches and output; second run is a full hit (launch once total)', async () => {
    const { launchObsidian, renderWithBackground } = await import('../src/harness.js');

    // Pre-create the raw file the miss path copies from (harness is mocked).
    fs.writeFileSync(rawPath(), 'raw-bytes');

    // Run 1: cache miss → launch, scene, copy, cache writes
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(runnerInstance.runScene).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(outPath(), 'utf8')).toBe('raw-bytes');
    expect(fs.existsSync(recCache())).toBe(true);
    expect(fs.existsSync(renderCache())).toBe(true);
    expect(renderWithBackground).not.toHaveBeenCalled();

    // Run 2: identical script + settings → full hit, no second launch
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(runnerInstance.runScene).toHaveBeenCalledTimes(1); // unchanged from run 1
  });

  it('partial hit: render settings change → re-render from cached raw, still one launch', async () => {
    const { launchObsidian, renderWithBackground } = await import('../src/harness.js');
    vi.mocked(renderWithBackground).mockResolvedValue(undefined);
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord(); // miss → establishes both hashes
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    await runRecord({ backgroundColor: '111111' }); // render hash changes, recording hash doesn't
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(renderWithBackground).toHaveBeenCalledTimes(1);
    const [raw, out] = vi.mocked(renderWithBackground).mock.calls[0];
    expect(raw).toBe(rawPath());
    expect(out).toBe(outPath());
    expect(runnerInstance.runScene).toHaveBeenCalledTimes(1); // no re-record
  });

  it('cache miss: script content change → second full launch', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    fs.writeFileSync(scriptPath, '// v2 content — different recording hash\n');
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(2);
  });

  it('--vault: copies the vault for real, skips setupVault, removes temp vault in finally', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const { setupVault } = await import('../src/vault.js');
    const vaultSrc = path.join(tmpDir, 'my-vault');
    fs.mkdirSync(vaultSrc, { recursive: true });
    fs.writeFileSync(path.join(vaultSrc, 'sentinel.md'), 'keep me');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord({ vault: vaultSrc });

    expect(setupVault).not.toHaveBeenCalled();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    const launchConfig = vi.mocked(launchObsidian).mock.calls[0][0] as { vaultDir: string };
    expect(path.basename(launchConfig.vaultDir)).toMatch(/^\.tmp-vault-/); // ran against a temp copy
    const copied = fs.readdirSync(outputDir).filter((n) => n.startsWith('.tmp-vault-'));
    expect(copied).toHaveLength(0); // finally DID rm it — the temp copy never outlives the run
  });

  it('default path: setup.themes community names install at vault setup (regression: the loop was dropped)', async () => {
    const { installCommunityTheme } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { themes: ['minimal'] },
    } as never);

    await runRecord();

    // Without this install the theme action fails at runtime: the runner
    // guards on app.customCss.themes and throws for an uninstalled name.
    expect(installCommunityTheme).toHaveBeenCalledTimes(1);
    // Plan 099: the third arg is now an opts object ({ timeoutMs, cacheDir })
    // instead of a bare timeout number.
    expect(installCommunityTheme).toHaveBeenCalledWith(
      expect.any(String),
      'minimal',
      expect.objectContaining({ timeoutMs: expect.any(Number) }),
    );
  });

  // ── plan 095: community plugins install at vault setup ──────────────────
  it('setup.plugins: community entries install at vault setup with enabled + timeout', async () => {
    const { installCommunityPlugin } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { plugins: ['Dataview', { id: 'obsidian-charts', enabled: false }] },
    } as never);

    await runRecord();

    expect(installCommunityPlugin).toHaveBeenCalledTimes(2);
    // String entry: installed by NAME, enabled by default.
    expect(installCommunityPlugin).toHaveBeenCalledWith(expect.any(String), 'Dataview', {
      enabled: true,
      timeoutMs: expect.any(Number),
    });
    // Object entry: enabled:false stages files but never registers — the
    // verify pass must NOT expect it (excluded by construction).
    expect(installCommunityPlugin).toHaveBeenCalledWith(expect.any(String), 'obsidian-charts', {
      enabled: false,
      timeoutMs: expect.any(Number),
    });
    // Verify pass covers only ENABLED ids — the disabled entry is absent from
    // the loaded-check evaluates.
    const idChecks = page.evaluate.mock.calls
      .filter((c) => typeof c[1] === 'string' && String(c[1]).length > 0)
      .map((c) => c[1]);
    expect(idChecks).toContain('Dataview');
    expect(idChecks).not.toContain('obsidian-charts');
  });

  it('setup.plugins: local { id, sourceDir } entries install + register pre-launch', async () => {
    const { installPlugin, registerPlugin } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const src = path.join(tmpDir, 'my-plugin-build');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'main.js'), '// p');
    fs.writeFileSync(path.join(src, 'manifest.json'), '{}');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { plugins: [{ id: 'my-plugin', sourceDir: src }] },
    } as never);

    await runRecord();

    expect(installPlugin).toHaveBeenCalledWith(expect.any(String), 'my-plugin', src);
    expect(registerPlugin).toHaveBeenCalledWith(expect.any(String), 'my-plugin');
    const idChecks = page.evaluate.mock.calls.map((c) => c[1]);
    expect(idChecks).toContain('my-plugin');
  });

  // ── plan 100: version pinning ─────────────────────────────────────────
  it('setup.plugins: { id, version } passes the pin through to installCommunityPlugin', async () => {
    const { installCommunityPlugin } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { plugins: [{ id: 'dataview', version: '0.5.59' }] },
    } as never);

    await runRecord();

    expect(installCommunityPlugin).toHaveBeenCalledWith(
      expect.any(String),
      'dataview',
      expect.objectContaining({ version: '0.5.59', enabled: true }),
    );
  });

  it('setup.themes: { name, version } passes the pin through to installCommunityTheme', async () => {
    const { installCommunityTheme } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { themes: [{ name: 'Minimal', version: '9.1.4' }] },
    } as never);

    await runRecord();

    expect(installCommunityTheme).toHaveBeenCalledWith(
      expect.any(String),
      'Minimal',
      expect.objectContaining({ version: '9.1.4' }),
    );
  });

  it('plan 100: sourceDir + version on one plugin entry fails loud BEFORE launch', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { plugins: [{ id: 'x', sourceDir: 'y', version: 'z' }] },
    } as never);

    await runRecord();

    const msgs = errSpy.mock.calls.map((c) => String(c.join(' '))).join('\n');
    expect(msgs).toContain('sourceDir and version cannot both be set');
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled(); // failed BEFORE launch
    errSpy.mockRestore();
  });

  it('plan 100: sourceDir + version on one theme entry fails loud BEFORE launch', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { themes: [{ name: 'skin', sourceDir: './skin', version: '1.0' }] },
    } as never);

    await runRecord();

    const msgs = errSpy.mock.calls.map((c) => String(c.join(' '))).join('\n');
    expect(msgs).toContain('sourceDir and version cannot both be set');
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('plan 095: settings.theme not in the vault → setup fails loud naming what is installed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { settings: { theme: 'Nonexistent Theme' } },
    } as never);

    await runRecord();

    const msgs = errSpy.mock.calls.map((c) => String(c.join(' '))).join('\n');
    expect(msgs).toContain('settings.theme "Nonexistent Theme" is not installed');
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled(); // failed BEFORE launch
    errSpy.mockRestore();
  });

  it('plan 095: settings.theme with a matching installed theme records fine (case-insensitive)', async () => {
    fs.writeFileSync(rawPath(), 'raw-bytes');
    // Satisfy validateDefaultTheme: real fs under the temp vault path the
    // default vault branch uses (setupVault itself is mocked).
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { themes: ['Minimal'], settings: { theme: 'minimal' } },
    } as never);
    const { installCommunityTheme } = await import('../src/vault.js');
    vi.mocked(installCommunityTheme).mockImplementation(async (vaultDir: string, name: string) => {
      fs.mkdirSync(path.join(vaultDir, '.obsidian', 'themes', name), { recursive: true });
    });

    await runRecord();

    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).toHaveBeenCalledTimes(1); // recorded — no validation error
  });

  it('--vault-config: script setup overrides config settings (docs precedence)', async () => {
    const { setupVault } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const cfg = path.join(tmpDir, 'vault.json');
    fs.writeFileSync(cfg, JSON.stringify({ settings: { spellcheck: true } }));

    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { settings: { spellcheck: false } },
    } as never);

    await runRecord({ vaultConfig: cfg });

    expect(setupVault).toHaveBeenCalledTimes(1);
    const [, config] = vi.mocked(setupVault).mock.calls[0];
    expect((config as { settings: Record<string, unknown> }).settings).toEqual({
      spellcheck: false,
    });
  });

  it('--vault + --vault-config together fails fast with ✗ and exit 1', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      runRecord({ vault: '/unused/vault', vaultConfig: '/unused/cfg.json' }),
    ).rejects.toThrow('process.exit:1');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('--vault-config'));
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled();
    const { setupVault } = await import('../src/vault.js');
    expect(setupVault).not.toHaveBeenCalled();

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('default vault: setupVault called with Untitled.md fixture', async () => {
    const { setupVault } = await import('../src/vault.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    expect(setupVault).toHaveBeenCalledTimes(1);
    const [, config] = vi.mocked(setupVault).mock.calls[0];
    const files = (config as { files: Array<{ path: string }> }).files;
    expect(files[0].path).toBe('Untitled.md');
  });

  it('order invariant: title card painted → 200ms wait → startRecording (DESIGN.md)', async () => {
    const sequence: string[] = [];
    runnerInstance.displayTitleCard.mockImplementation(async () => {
      sequence.push('displayTitleCard');
    });
    page.waitForTimeout.mockImplementation(async (ms: number) => {
      if (ms === 200) sequence.push('paint-wait-200');
    });
    launchResult.startRecording.mockImplementation(async () => {
      sequence.push('startRecording');
    });

    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      titleCard: { text: 'T', duration: 1 },
    } as never);

    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();

    const cardIdx = sequence.indexOf('displayTitleCard');
    const waitIdx = sequence.indexOf('paint-wait-200');
    const recIdx = sequence.indexOf('startRecording');
    expect(cardIdx).toBeGreaterThanOrEqual(0);
    expect(waitIdx).toBeGreaterThan(cardIdx);
    expect(recIdx).toBeGreaterThan(waitIdx);
    expect(runnerInstance.waitForTitleCard).toHaveBeenCalled(); // held for the card duration after recording started
  });

  it('layout issues from page.evaluate are logged with ! Layout:', async () => {
    const logSpy = vi.spyOn(console, 'log');
    page.evaluate.mockResolvedValue(['right sidebar collapse failed: boom']);
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('! Layout:');
    expect(logged).toContain('right sidebar collapse failed: boom');
    logSpy.mockRestore();
  });

  it('plugin rebuild invalidates the recording cache (OBS-1 fingerprint)', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const pluginDir = path.join(tmpDir, 'my-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'main.js'), 'console.log(1)');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord({ pluginPath: pluginDir });
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    // Same build → full cache hit, no second launch
    await runRecord({ pluginPath: pluginDir });
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    // Rebuild in place (different size + mtime) → recording hash changes → miss
    fs.writeFileSync(path.join(pluginDir, 'main.js'), 'console.log(2); // v2 rebuild output');
    await runRecord({ pluginPath: pluginDir });
    expect(launchObsidian).toHaveBeenCalledTimes(2);
  });

  // Plan 036: the plugin verification pass — the `✓ Plugin loaded` message is
  // owned by real verification after launch, never printed merely because
  // --plugin-path was passed.
  it('plugin gate: absent plugin → gate set + loadPlugin evaluate ran, then ✓ logged once', async () => {
    const logSpy = vi.spyOn(console, 'log');
    const pluginDir = path.join(tmpDir, 'my-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'main.js'), 'console.log(1)');
    // check (absent) → gate bootstrap + loadPlugin → recheck (loaded)
    page.evaluate
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(true);
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord({ pluginPath: pluginDir });

    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged.match(/✓ Plugin loaded: my-plugin/g)?.length).toBe(1);
    // First evaluate is the loaded-check, naming the plugin id.
    expect(page.evaluate.mock.calls[0][1]).toBe('my-plugin');
    // Second evaluate is the gate bootstrap: executing it sets the
    // enable-plugin localStorage gate and calls loadPlugin with the id.
    const [gateFn, gateArg] = page.evaluate.mock.calls[1];
    const loadPlugin = vi.fn().mockResolvedValue(undefined);
    const setItem = vi.fn();
    vi.stubGlobal('window', { app: { appId: 'gate-test-app', plugins: { loadPlugin } } });
    vi.stubGlobal('localStorage', { setItem });
    try {
      await gateFn(gateArg);
      expect(setItem).toHaveBeenCalledWith('enable-plugin-gate-test-app', 'true');
      expect(loadPlugin).toHaveBeenCalledWith('my-plugin');
    } finally {
      vi.unstubAllGlobals();
    }
    // Third evaluate is the post-load recheck.
    expect(page.evaluate.mock.calls[2][1]).toBe('my-plugin');
    logSpy.mockRestore();
  });

  it('plugin gate: plugin never loads → exit 1 with the remediation error naming the id', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pluginDir = path.join(tmpDir, 'my-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'main.js'), 'console.log(1)');
    page.evaluate.mockResolvedValue(false); // absent before AND after the load attempt

    await runRecord({ pluginPath: pluginDir });

    expect(process.exitCode).toBe(1);
    expect(errSpy.mock.calls.map((c) => String(c.join(' '))).join('\n')).toContain(
      'Plugin "my-plugin" was staged but did not load',
    );
    errSpy.mockRestore();
  });

  it('plugin gate: community-catalog plugin already loaded → fast path, no gate evaluate, no extra log', async () => {
    const logSpy = vi.spyOn(console, 'log');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { plugins: ['obsidian-charts'] },
    } as never);
    // Default evaluate mock resolves truthy ([] → truthy) → already-loaded
    // fast path for every check.
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toContain('✓ Plugin loaded');
    // The loaded-check evaluate runs once with the id, but the gate-bootstrap
    // evaluate (localStorage + loadPlugin) never does.
    const idChecks = page.evaluate.mock.calls.filter((c) => c[1] === 'obsidian-charts');
    expect(idChecks.length).toBe(1);
    expect(page.evaluate.mock.calls.some((c) => String(c[0]).includes('enable-plugin'))).toBe(
      false,
    );
    logSpy.mockRestore();
  });

  it('plugin gate: stills mode (--stills --plugin-path) runs the verification pass too', async () => {
    const logSpy = vi.spyOn(console, 'log');
    const pluginDir = path.join(tmpDir, 'my-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'main.js'), 'console.log(1)');
    page.evaluate
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(true);

    await runRecord({ stills: true, pluginPath: pluginDir });

    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged.match(/✓ Plugin loaded: my-plugin/g)?.length).toBe(1);
    expect(page.evaluate.mock.calls[0][1]).toBe('my-plugin');
    logSpy.mockRestore();
  });

  it('changing actionDelay invalidates the recording cache (OBS capture inputs)', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    await runRecord({ actionDelay: '0' });
    expect(launchObsidian).toHaveBeenCalledTimes(2);
  });

  it('changing --overlay invalidates the recording cache', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    await runRecord({ overlay: false });
    expect(launchObsidian).toHaveBeenCalledTimes(2);
  });

  it('changing vault-config content invalidates the recording cache', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    const cfg = path.join(tmpDir, 'vault.json');
    fs.writeFileSync(cfg, JSON.stringify({ settings: { spellcheck: false } }));

    await runRecord({ vaultConfig: cfg });
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    await runRecord({ vaultConfig: cfg });
    expect(launchObsidian).toHaveBeenCalledTimes(1); // unchanged → hit

    fs.writeFileSync(cfg, JSON.stringify({ settings: { spellcheck: true } }));
    await runRecord({ vaultConfig: cfg });
    expect(launchObsidian).toHaveBeenCalledTimes(2); // fingerprint changed → miss
  });

  // ── Plan 021: failure/cleanup path of record.run ─────────────────────────

  it('launchObsidian failure: exit 1, no cleanup leaked, temp dirs removed', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const rmSpy = vi.spyOn(fs.promises, 'rm');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(launchObsidian).mockRejectedValueOnce(new Error('launch boom'));

    await runRecord();

    expect(process.exitCode).toBe(1);
    // launch rejected → no ScreencastHandle was ever assigned, so nothing to reap
    expect(launchResult.cleanup).not.toHaveBeenCalled();
    const rmTargets = rmSpy.mock.calls.map((c) => String(c[0]));
    expect(rmTargets.some((p) => p.startsWith(path.join(outputDir, '.tmp-vault-')))).toBe(true);
    expect(rmTargets.some((p) => p.startsWith(path.join(outputDir, '.tmp-userdata-')))).toBe(true);
    errSpy.mockRestore();
  });

  it('runScene failure: exit 1, cleanup reaps the recording, temp dirs removed, partial message names the raw path', async () => {
    const rmSpy = vi.spyOn(fs.promises, 'rm');
    const logSpy = vi.spyOn(console, 'log');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    runnerInstance.runScene.mockRejectedValueOnce(new Error('scene boom'));

    await runRecord({ partial: true });

    expect(process.exitCode).toBe(1);
    expect(launchResult.cleanup).toHaveBeenCalled(); // finally reaps Obsidian + screencast
    const rmTargets = rmSpy.mock.calls.map((c) => String(c[0]));
    expect(rmTargets.some((p) => p.startsWith(path.join(outputDir, '.tmp-vault-')))).toBe(true);
    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('Partial recording may be available');
    expect(logged).toContain(rawPath()); // the raw path the user can salvage
    errSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('loadScript failure: ✗ Failed to load script + process.exit(1)', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockImplementation(() => {
      throw new Error('bad export');
    });

    await expect(runRecord()).rejects.toThrow('process.exit:1');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗ Failed to load script'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('bad export'));

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  // ── Plan 021: resetLayout's browser body, executed (not just invoked) ────

  it('resetLayout body: detaches leaves, collapses sidebars, reports right-split failure, hides chrome', async () => {
    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();

    // The only page.evaluate during a run comes from resetLayout (runner is mocked)
    const [fn, arg] = page.evaluate.mock.calls[0] as [
      (s: unknown) => unknown,
      Record<string, boolean>,
    ];
    // Maintainer rule (2026-10-03): the ribbon defaults to VISIBLE — it is part
    // of the Obsidian look — while the sidebars and status bar still default to hidden.
    expect(arg).toEqual({
      hideLeftSidebar: true,
      hideRightSidebar: true,
      hideRibbon: false,
      hideStatusBar: true,
    });

    const leaf = { detach: vi.fn() };
    const collapseLeft = vi.fn();
    const collapseRight = vi.fn(() => {
      throw new Error('boom');
    });
    const ribbon = { style: {} as Record<string, string> };
    const statusBar = { style: {} as Record<string, string> };
    vi.stubGlobal('window', {
      app: {
        workspace: {
          getLeavesOfType: vi.fn(() => [leaf, leaf]),
          leftSplit: { collapse: collapseLeft },
          rightSplit: { collapse: collapseRight },
        },
      },
    });
    vi.stubGlobal('document', {
      querySelector: vi.fn((sel: string) => (sel === '.workspace-ribbon' ? ribbon : statusBar)),
    });
    try {
      const issues = (await fn(arg)) as string[];
      expect(leaf.detach).toHaveBeenCalledTimes(2);
      expect(collapseLeft).toHaveBeenCalled();
      expect(collapseRight).toHaveBeenCalled();
      expect(issues).toEqual(['right sidebar collapse failed: boom']); // reported, not swallowed
      // Default is visible, so the ribbon is left untouched here.
      expect(ribbon.style.display).toBeUndefined();
      expect(statusBar.style.display).toBe('none');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('resetLayout body: hideRibbon hides it; default clears Obsidian\u2019s leftover inline display:none', async () => {
    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();
    const [fn] = page.evaluate.mock.calls[0] as [(s: unknown) => unknown, Record<string, boolean>];

    const ribbon = { style: {} as Record<string, string> };
    const statusBar = { style: {} as Record<string, string> };
    vi.stubGlobal('window', {
      app: {
        workspace: {
          getLeavesOfType: vi.fn(() => []),
          leftSplit: { collapse: vi.fn() },
          rightSplit: { collapse: vi.fn() },
        },
      },
    });
    vi.stubGlobal('document', {
      querySelector: vi.fn((sel: string) => (sel === '.workspace-ribbon' ? ribbon : statusBar)),
    });
    try {
      // Explicit hide still works.
      await fn({
        hideLeftSidebar: false,
        hideRightSidebar: false,
        hideRibbon: true,
        hideStatusBar: false,
      });
      expect(ribbon.style.display).toBe('none');

      // Default path: Obsidian sometimes leaves display:none behind when it
      // starts with the left split collapsed — the recorder clears it.
      ribbon.style.display = 'none';
      await fn({
        hideLeftSidebar: true,
        hideRightSidebar: true,
        hideRibbon: false,
        hideStatusBar: true,
      });
      expect(ribbon.style.display).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // ── Plan 021: cache-key encode/capture fields not covered by plan 013 ────

  it('changing fps, crf, preset, or width each invalidates the recording cache', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const changedOpts: Array<Record<string, string>> = [
      { fps: '60' },
      { crf: '18' },
      { preset: 'medium' },
      { width: '800' },
    ];
    fs.writeFileSync(rawPath(), 'raw-bytes');

    for (const changed of changedOpts) {
      vi.mocked(launchObsidian).mockClear();
      await runRecord();
      expect(launchObsidian).toHaveBeenCalledTimes(1); // baseline (miss vs previous opts)
      await runRecord(changed);
      expect(launchObsidian).toHaveBeenCalledTimes(2); // changed field → recording hash miss
    }
  });

  // Layout defaults resolve into screencast pixels, so they must invalidate the
  // recording cache — otherwise flipping the ribbon default would keep serving
  // videos recorded under the old look (the script file never changed).
  it('changing a layout flag in setup invalidates the recording cache', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    // Same script file, different layout: the resolved flags are part of the
    // recording hash, so this must miss and re-record.
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      setup: { hideRibbon: true },
    } as never);
    vi.mocked(launchObsidian).mockClear();
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);
  });

  // Plan 058: a script's own width/height used to be decorative — parseResolution
  // never read them, so a script authored at 1280x800 recorded at the 1024x640
  // default. They now drive the viewport, below --width/--height and
  // setup.windowSize, above --resolution.
  const launchedSize = (launchObsidian: ReturnType<typeof vi.fn>) =>
    launchObsidian.mock.calls[0][0] as { width: number; height: number };

  it("the script's own width/height size the recording (no flag required)", async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      width: 1280,
      height: 800,
    } as never);
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord({ resolution: '1024x640' });
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(launchedSize(vi.mocked(launchObsidian))).toMatchObject({
      width: 1280,
      height: 800,
    });
  });

  it('resolution precedence: --width/--height > setup.windowSize > script width/height > --resolution', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');

    // setup.windowSize beats the script's own width/height.
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      width: 1280,
      height: 800,
      setup: { windowSize: { width: 1600, height: 900 } },
    } as never);
    await runRecord();
    expect(launchedSize(vi.mocked(launchObsidian))).toMatchObject({
      width: 1600,
      height: 900,
    });

    // --width/--height beats everything.
    vi.mocked(launchObsidian).mockClear();
    await runRecord({ width: '800', height: '600' });
    expect(launchedSize(vi.mocked(launchObsidian))).toMatchObject({
      width: 800,
      height: 600,
    });
  });

  it('a script width/height change invalidates the recording cache', async () => {
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      width: 1280,
      height: 800,
    } as never);
    vi.mocked(launchObsidian).mockClear();
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(1); // resolved size is in recOpts
  });

  it('non-numeric --resolution fails fast with ✗ before any launch', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loadScript } = await import('../src/commands/load-script.js');

    // No --width/--height, no windowSize, and no script width/height → the
    // --resolution parts are what parseResolution validates (plan 058).
    const sizeless = { ...scriptObj() } as Record<string, unknown>;
    delete sizeless.width;
    delete sizeless.height;
    vi.mocked(loadScript).mockReturnValue(sizeless as never);

    await expect(runRecord({ resolution: 'abcx640' })).rejects.toThrow('process.exit:1');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('--resolution'));
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled();

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  // ── Plan 030: stills-only mode, stable ids, stills cache ─────────────────

  /** Script whose single scene ends in one stable-id screenshot. */
  const stillsScriptObj = () => ({
    ...scriptObj(),
    scenes: [
      {
        id: 's1',
        name: 'scene one',
        actions: [{ type: 'screenshot', name: 'dashboard', id: 'dashboard-view' }],
      },
    ],
  });

  /** Make the mocked page's screenshot write real bytes (real-fs capture). */
  const makePageWriteScreenshots = () => {
    page.screenshot.mockImplementation(async ({ path }: { path: string }) => {
      fs.writeFileSync(path, 'png-bytes');
    });
  };

  it('--stills run: no screencast, no render, no video cache — stable-id PNG lands in outputDir', async () => {
    runnerControl.useRealRunner = true;
    const { launchObsidian, renderWithBackground } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    makePageWriteScreenshots();

    await runRecord({ stills: true });

    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(launchResult.startRecording).not.toHaveBeenCalled();
    expect(renderWithBackground).not.toHaveBeenCalled();
    expect(fs.existsSync(outPath())).toBe(false);
    expect(fs.existsSync(rawPath())).toBe(false);
    expect(fs.existsSync(recCache())).toBe(false);
    expect(fs.existsSync(renderCache())).toBe(false);
    // scenes still ran: the real SceneRunner executed the screenshot action
    expect(fs.existsSync(path.join(outputDir, 'dashboard-view.png'))).toBe(true);
    expect(fs.readFileSync(path.join(outputDir, 'dashboard-view.png'), 'utf8')).toBe('png-bytes');
    expect(fs.existsSync(stillsCache())).toBe(true);
  });

  it('same script without --stills: startRecording called once (back-compat guard)', async () => {
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    expect(launchResult.startRecording).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(recCache())).toBe(true); // video cache written as always
    expect(fs.existsSync(stillsCache())).toBe(false); // video runs never touch it
  });

  // ── Plan 047: preview mode — the full rehearsal, zero capture ────────────

  it('--preview: launch + scenes + cards run, but no screencast, no render, no files (plan 047)', async () => {
    const { launchObsidian, renderWithBackground } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...stillsScriptObj(),
      titleCard: { text: 'Preview', duration: 2 },
    } as never);
    makePageWriteScreenshots(); // even a screenshot-capable page must not capture in preview

    await runRecord({ preview: true, screenshots: true });

    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(runnerInstance.runScene).toHaveBeenCalledTimes(1);
    expect(launchResult.startRecording).not.toHaveBeenCalled();
    expect(renderWithBackground).not.toHaveBeenCalled();
    // No output artifacts and no cache tiers touched by a preview run.
    expect(fs.existsSync(outPath())).toBe(false);
    expect(fs.existsSync(rawPath())).toBe(false);
    expect(fs.existsSync(recCache())).toBe(false);
    expect(fs.existsSync(renderCache())).toBe(false);
    expect(fs.existsSync(stillsCache())).toBe(false);
    // The rehearsal keeps cursor and overlays visible, and cannot capture —
    // even with --screenshots passed (preview wins over capture flags).
    const { SceneRunner } = await import('../src/runner.js');
    const config = vi.mocked(SceneRunner).mock.calls.at(-1)![1] as {
      showOverlays: boolean;
      showCursor: boolean;
      screenshots: boolean;
      stillsOnly: boolean;
    };
    expect(config.showOverlays).toBe(true);
    expect(config.showCursor).toBe(true);
    expect(config.screenshots).toBe(false);
    expect(config.stillsOnly).toBe(false);
    // The rehearsal includes the cards: title card displayed and held.
    expect(runnerInstance.displayTitleCard).toHaveBeenCalledTimes(1);
    expect(runnerInstance.waitForTitleCard).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(path.join(outputDir, 'dashboard-view.png'))).toBe(false);
  });

  it('duplicate screenshot ids fail fast with exit 1 naming the id', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      scenes: [
        { id: 's1', name: 'one', actions: [{ type: 'screenshot', name: 'a', id: 'dash' }] },
        { id: 's2', name: 'two', actions: [{ type: 'screenshot', name: 'b', id: 'dash' }] },
      ],
    } as never);

    await expect(runRecord({ stills: true })).rejects.toThrow('process.exit:1');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('✗'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('dash'));
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled();

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('non-kebab screenshot id ("Dashboard!") fails fast with exit 1 naming the id and scene', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...scriptObj(),
      scenes: [
        { id: 's1', name: 'one', actions: [{ type: 'screenshot', name: 'a', id: 'Dashboard!' }] },
      ],
    } as never);

    await expect(runRecord({ stills: true })).rejects.toThrow('process.exit:1');
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Dashboard!'));
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('one'));
    const { launchObsidian } = await import('../src/harness.js');
    expect(launchObsidian).not.toHaveBeenCalled();

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('stills cache: hit skips relaunch, --no-cache forces, video cache unaffected (no cross-poisoning)', async () => {
    runnerControl.useRealRunner = true;
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    makePageWriteScreenshots();

    // Run 1: miss → launch, capture, write stills hash
    await runRecord({ stills: true });
    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(stillsCache())).toBe(true);

    // Run 2: identical → stills cache hit, no relaunch
    await runRecord({ stills: true });
    expect(launchObsidian).toHaveBeenCalledTimes(1);

    // Run 3: --no-cache forces a relaunch
    await runRecord({ stills: true, cache: false });
    expect(launchObsidian).toHaveBeenCalledTimes(2);

    // Cross-poisoning guard: a video run of the same script still misses the
    // video cache (stills runs never wrote video hashes).
    runnerControl.useRealRunner = false;
    fs.writeFileSync(rawPath(), 'raw-bytes');
    await runRecord();
    expect(launchObsidian).toHaveBeenCalledTimes(3);
    expect(fs.existsSync(recCache())).toBe(true);
  });

  it('stills-only mode: SceneRunner constructed with showCursor:false and showOverlays:false', async () => {
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);

    await runRecord({ stills: true });

    const { SceneRunner } = await import('../src/runner.js');
    const config = vi.mocked(SceneRunner).mock.calls[0][1] as {
      showCursor: boolean;
      showOverlays: boolean;
      stillsOnly: boolean;
    };
    expect(config.showCursor).toBe(false);
    expect(config.showOverlays).toBe(false);
    expect(config.stillsOnly).toBe(true);
  });

  // ── Plan 031: stillsScale threading ──────────────────────────────────────

  it('script stills.scale 2 is threaded into the SceneRunner config', async () => {
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...stillsScriptObj(),
      stills: { scale: 2 },
    } as never);

    await runRecord({ stills: true });

    const { SceneRunner } = await import('../src/runner.js');
    const config = vi.mocked(SceneRunner).mock.calls[0][1] as { stillsScale?: number };
    expect(config.stillsScale).toBe(2);
  });

  it('--stills-scale CLI flag overrides script stills.scale', async () => {
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue({
      ...stillsScriptObj(),
      stills: { scale: 2 },
    } as never);

    await runRecord({ stills: true, stillsScale: '3' });

    const { SceneRunner } = await import('../src/runner.js');
    const config = vi.mocked(SceneRunner).mock.calls[0][1] as { stillsScale?: number };
    expect(config.stillsScale).toBe(3);
  });

  it('no stills config → SceneRunner stillsScale defaults to 1', async () => {
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);

    await runRecord({ stills: true });

    const { SceneRunner } = await import('../src/runner.js');
    const config = vi.mocked(SceneRunner).mock.calls[0][1] as { stillsScale?: number };
    expect(config.stillsScale).toBe(1);
  });

  // ── Plan 032: stills manifest ────────────────────────────────────────────

  const manifestPath = () => path.join(outputDir, 'manifest.json');
  const toolPkg = JSON.parse(
    fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
  ) as { version: string };
  const sha256 = (content: string | Buffer) =>
    crypto.createHash('sha256').update(content).digest('hex');

  it('--stills run writes manifest.json with capture metadata and correct content hashes', async () => {
    runnerControl.useRealRunner = true;
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    makePageWriteScreenshots();
    const logSpy = vi.spyOn(console, 'log');

    await runRecord({ stills: true });

    expect(fs.existsSync(manifestPath())).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath(), 'utf8'));
    expect(manifest.odrVersion).toBe(toolPkg.version);
    expect(new Date(manifest.generatedAt).toISOString()).toBe(manifest.generatedAt);
    expect(manifest.script).toEqual({
      id: 'rec-test',
      file: 'demo.ts',
      hash: sha256(fs.readFileSync(scriptPath, 'utf8')),
    });
    expect(manifest.stills).toEqual([
      {
        id: 'dashboard-view',
        name: 'dashboard',
        file: 'dashboard-view.png',
        format: 'png',
        width: 1024, // full-viewport clip from the mocked 1024x640 viewport
        height: 640,
        density: 1,
        clipSelector: null,
        sha256: sha256('png-bytes'), // equals a locally computed hash of the file
      },
    ]);
    const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('▸ Manifest:');
    expect(logged).toContain('manifest.json (1 stills)');
    logSpy.mockRestore();
  });

  it('video-only run (no captures) writes no manifest', async () => {
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    expect(fs.existsSync(manifestPath())).toBe(false);
  });

  it('combined video run with captures writes the manifest too', async () => {
    runnerInstance.captures = [
      {
        id: null,
        name: 'numbered shot',
        file: '001-numbered-shot.png',
        format: 'png',
        width: 800,
        height: 400,
        density: 2,
        clipSelector: '.some-panel',
      },
    ];
    fs.writeFileSync(rawPath(), 'raw-bytes');
    fs.writeFileSync(path.join(outputDir, '001-numbered-shot.png'), 'numbered-bytes');

    await runRecord();

    const manifest = JSON.parse(fs.readFileSync(manifestPath(), 'utf8'));
    expect(manifest.stills[0]).toMatchObject({
      id: null,
      name: 'numbered shot',
      file: '001-numbered-shot.png',
      density: 2,
      clipSelector: '.some-panel',
      sha256: sha256('numbered-bytes'),
    });
  });

  it('plan 061: a video run writes the timing sidecar; reduced modes write none', async () => {
    // A sidecar is what lets the editor's Review mode map the board's
    // estimated clips onto real video time, so it must exist exactly when a
    // video does — and never for a run that captured nothing.
    const timelinePath = () => path.join(outputDir, 'timeline.json');
    const readTimeline = () => JSON.parse(fs.readFileSync(timelinePath(), 'utf8'));

    runnerInstance.timings = [
      { kind: 'action', sceneIndex: 0, actionIndex: 0, type: 'open-file', startMs: 0, endMs: 530 },
      { kind: 'action', sceneIndex: 0, actionIndex: 1, type: 'wait', startMs: 530, endMs: 1330 },
      { kind: 'scene', sceneIndex: 0, actionIndex: -1, startMs: 0, endMs: 1630 },
    ];
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    const timeline = readTimeline();
    expect(timeline.video.file).toBe(path.basename(outPath()));
    expect(timeline.video.captureMs).toBe(1630);
    // The script hash is the same recipe the stills manifest uses, which is
    // how the editor tells "matches the script on disk" from "script moved on".
    expect(timeline.script.hash).toBe(sha256(fs.readFileSync(scriptPath, 'utf8')));
    // Markers are emitted in ascending time order so a consumer walks them once.
    const starts = timeline.markers.map((m: any) => m.startMs);
    expect(starts).toEqual([...starts].sort((a: number, b: number) => a - b));
    expect(timeline.markers.filter((m: any) => m.kind === 'action')).toHaveLength(2);
    expect(timeline.markers.filter((m: any) => m.kind === 'scene')).toHaveLength(1);

    // --preview never calls startRecording(), so it must write no sidecar.
    fs.rmSync(timelinePath(), { force: true });
    runnerInstance.timings = [];
    await runRecord({ preview: true });
    expect(fs.existsSync(timelinePath())).toBe(false);

    // --stills captures no video either.
    await runRecord({ stills: true });
    expect(fs.existsSync(timelinePath())).toBe(false);
  });

  it('plan 066: captureMs is the capture WINDOW, and the origin is the first frame', async () => {
    // The sidecar's captureMs used to be "the last marker's end", while the
    // video ran on to the end of the pipe. Comparing the two made every run
    // read as drift. Both now describe the same interval: the wall clock the
    // harness actually captured between the first frame and the flushed tail.
    const FIRST = 5_000_000;
    const LAST = 5_009_300; // a 9300ms window
    launchResult.startRecording.mockResolvedValue({
      startedAt: FIRST,
      endedAt: null,
      frames: 279,
      clampLostFrames: 0,
    });
    (launchResult as any).getCaptureStats = vi.fn(() => ({
      startedAt: FIRST,
      endedAt: LAST,
      frames: 279,
      clampLostFrames: 0,
    }));

    runnerInstance.timings = [
      { kind: 'scene', sceneIndex: 0, actionIndex: -1, startMs: 0, endMs: 1630 },
    ];
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    const timeline = JSON.parse(fs.readFileSync(path.join(outputDir, 'timeline.json'), 'utf8'));
    // NOT 1630 (the last marker) — the interval the video actually covers.
    expect(timeline.video.captureMs).toBe(9300);
    expect(timeline.video.frames).toBe(279);
    expect(timeline.video.fps).toBe(30);
    expect(timeline.video.clampLostMs).toBe(0);
    // Markers are still relative to the capture origin, so they are unchanged:
    // the origin moved, not the measurements.
    expect(timeline.markers[0]).toMatchObject({ kind: 'scene', startMs: 0, endMs: 1630 });
  });

  it('plan 066: frames the catch-up clamp refused are reported as lost time', async () => {
    // PERF-05's 2s clamp drops frames after a long stall — real time the wall
    // clock charged for and the video does not contain. Stating it is the whole
    // point of keeping it; the drift chip can now name the cause.
    const FIRST = 5_000_000;
    launchResult.startRecording.mockResolvedValue({
      startedAt: FIRST,
      endedAt: null,
      frames: 240,
      clampLostFrames: 90,
    });
    (launchResult as any).getCaptureStats = vi.fn(() => ({
      startedAt: FIRST,
      endedAt: FIRST + 11_000,
      frames: 240,
      clampLostFrames: 90,
    }));

    runnerInstance.timings = [
      { kind: 'scene', sceneIndex: 0, actionIndex: -1, startMs: 0, endMs: 1630 },
    ];
    fs.writeFileSync(rawPath(), 'raw-bytes');

    await runRecord();

    const timeline = JSON.parse(fs.readFileSync(path.join(outputDir, 'timeline.json'), 'utf8'));
    // 90 frames at 30fps = 3s the video is short by.
    expect(timeline.video.clampLostMs).toBe(3000);
    expect(timeline.video.frames).toBe(240);
    expect(timeline.video.captureMs).toBe(11_000);
  });

  it('stills cache hit skips relaunch AND does not rewrite the manifest', async () => {
    runnerControl.useRealRunner = true;
    const { launchObsidian } = await import('../src/harness.js');
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    makePageWriteScreenshots();

    await runRecord({ stills: true }); // miss → manifest written
    const before = fs.readFileSync(manifestPath(), 'utf8');
    const mtimeBefore = fs.statSync(manifestPath(), { bigint: true }).mtimeNs;

    await runRecord({ stills: true }); // cache hit → manifest untouched

    expect(launchObsidian).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(manifestPath(), 'utf8')).toBe(before);
    expect(fs.statSync(manifestPath(), { bigint: true }).mtimeNs).toBe(mtimeBefore);
  });

  it('captured still vanishing before manifest write fails the run with a plain error', async () => {
    runnerControl.useRealRunner = true;
    const { loadScript } = await import('../src/commands/load-script.js');
    vi.mocked(loadScript).mockReturnValue(stillsScriptObj() as never);
    makePageWriteScreenshots();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // cleanup runs after the scene loop but before the manifest write — use it
    // to delete the captured file mid-run.
    launchResult.cleanup.mockImplementation(async () => {
      fs.rmSync(path.join(outputDir, 'dashboard-view.png'), { force: true });
    });

    await runRecord({ stills: true });

    expect(process.exitCode).toBe(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('vanished'));
    expect(fs.existsSync(manifestPath())).toBe(false);
    errSpy.mockRestore();
  });
});
