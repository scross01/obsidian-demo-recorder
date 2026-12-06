import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import type { Page } from 'playwright';
import type { Action } from '../src/types.js';

const IS_MAC = process.platform === 'darwin';

function mockPage() {
  // One shared node for both locator chains. Plan 052 makes
  // `locator(sel).filter({ visible: true }).first()` the production path for
  // pointer actions, so the filtered node must expose the SAME action surface
  // as the plain `.first()` node — otherwise the mock, not the code, decides
  // what a run can do. Plan 033 introduced `filter` for `wait-for`'s visible
  // filter with only `waitFor` on it.
  const node = {
    click: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(null),
    scrollIntoViewIfNeeded: vi.fn().mockResolvedValue(undefined),
    fill: vi.fn().mockResolvedValue(undefined),
    selectOption: vi.fn().mockResolvedValue(undefined),
    dragTo: vi.fn().mockResolvedValue(undefined),
    isVisible: vi.fn().mockResolvedValue(true),
    boundingBox: vi.fn().mockResolvedValue(null),
    waitFor: vi.fn().mockResolvedValue(undefined),
  };
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    keyboard: { type: vi.fn(), press: vi.fn() },
    mouse: { click: vi.fn(), move: vi.fn(), down: vi.fn(), up: vi.fn() },
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue(node),
      evaluate: vi.fn().mockResolvedValue(null),
      dragTo: vi.fn().mockResolvedValue(undefined),
      // plan 033: wait-for filters to visible matches before taking the first
      // plan 052: so do the pointer actions.
      filter: vi.fn().mockReturnValue({ first: vi.fn().mockReturnValue(node) }),
    }),
    waitForSelector: vi.fn().mockResolvedValue(null),
    waitForFunction: vi.fn().mockResolvedValue(null),
    screenshot: vi.fn().mockResolvedValue(undefined),
    // plan 031: clip math needs the viewport; density tests use the CDP seam
    viewportSize: vi.fn().mockReturnValue({ width: 1280, height: 720 }),
    context: vi.fn().mockReturnValue({
      newCDPSession: vi.fn().mockResolvedValue({ send: vi.fn().mockResolvedValue(undefined) }),
    }),
  };
}

describe('SceneRunner', () => {
  let page: any;
  let runner: any;

  beforeEach(async () => {
    page = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    runner = new SceneRunner(page, { showOverlays: false });
  });

  // --- Action dispatch tests ---

  it('wait → waitForTimeout', async () => {
    await runner.runAction({ type: 'wait', ms: 500 });
    expect(page.waitForTimeout).toHaveBeenCalledWith(500);
  });

  it('type → keyboard.type', async () => {
    await runner.runAction({ type: 'type', text: 'hello', delay: 30 });
    expect(page.keyboard.type).toHaveBeenCalledWith('hello', { delay: 30 });
  });

  it('press → keyboard.press', async () => {
    await runner.runAction({ type: 'press', key: 'Enter' });
    expect(page.keyboard.press).toHaveBeenCalledWith('Enter');
  });

  it('press with repeat → keyboard.press N times', async () => {
    await runner.runAction({ type: 'press', key: 'Enter', repeat: 3 });
    expect(page.keyboard.press).toHaveBeenCalledTimes(3);
  });

  // TEST-04: execute the captured browser callback against a window stub —
  // these fail if the callback stops doing the work, not just if it was called.
  async function lastEvaluate() {
    const call = page.evaluate.mock.calls.at(-1) as [(arg: unknown) => unknown, unknown];
    return { fn: call[0], arg: call[1] };
  }

  it('command → calls executeCommandById with the id', async () => {
    await runner.runAction({ type: 'command', id: 'app:reload' });
    const { fn, arg } = await lastEvaluate();
    const executeCommandById = vi.fn();
    vi.stubGlobal('window', {
      app: { commands: { executeCommandById, commands: { 'app:reload': {} } } },
    });
    try {
      await fn(arg);
      expect(executeCommandById).toHaveBeenCalledWith('app:reload');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Plan 036: unknown command ids fail the run naming the id (fail fast) —
  // a command from a plugin that never loaded used to be silently invisible.
  it('command with unknown id → rejects naming the id', async () => {
    await runner.runAction({ type: 'command', id: 'ghost-plugin:missing' });
    const { fn, arg } = await lastEvaluate();
    vi.stubGlobal('window', {
      app: { commands: { executeCommandById: vi.fn(), commands: { 'other:cmd': {} } } },
    });
    try {
      await expect(fn(arg)).rejects.toThrow('Unknown command id "ghost-plugin:missing"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('open-command-palette → Meta+p / Control+p', async () => {
    await runner.runAction({ type: 'open-command-palette' });
    expect(page.keyboard.press).toHaveBeenCalledWith(IS_MAC ? 'Meta+p' : 'Control+p');
  });

  it('open-switcher → Meta+o / Control+o', async () => {
    await runner.runAction({ type: 'open-switcher' });
    expect(page.keyboard.press).toHaveBeenCalledWith(IS_MAC ? 'Meta+o' : 'Control+o');
  });

  // Plan 050 (probed live): the reading-mode id is `markdown:toggle-preview` —
  // the old `app:toggle-preview` does not exist in current Obsidian builds and
  // executeCommandById silently no-ops on unknown ids. `toggle-view` is
  // ensure-mode: it checks which view container is actually VISIBLE first
  // (Obsidian keeps both mounted), so it is idempotent and, for mode:'source'
  // out of reading mode, exits reading mode instead of the no-op
  // `editor:toggle-source`.
  const stubReadingView = (visible: boolean): void => {
    vi.stubGlobal('document', {
      querySelectorAll: () => [
        {
          offsetWidth: visible ? 100 : 0,
          offsetHeight: visible ? 100 : 0,
          getClientRects: () => (visible ? [{}] : []),
        },
      ],
    });
  };

  const stubToggleEnv = (
    ids: Record<string, unknown>,
  ): { executeCommandById: ReturnType<typeof vi.fn> } => {
    const executeCommandById = vi.fn();
    vi.stubGlobal('window', { app: { commands: { executeCommandById, commands: ids } } });
    return { executeCommandById };
  };

  it('toggle-view (default) in editing mode → editor:toggle-source', async () => {
    await runner.runAction({ type: 'toggle-view' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(false);
    const { executeCommandById } = stubToggleEnv({ 'editor:toggle-source': {} });
    try {
      await fn(arg);
      expect(executeCommandById).toHaveBeenCalledWith('editor:toggle-source');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggle-view mode=preview → markdown:toggle-preview', async () => {
    await runner.runAction({ type: 'toggle-view', mode: 'preview' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(false);
    const { executeCommandById } = stubToggleEnv({ 'markdown:toggle-preview': {} });
    try {
      await fn(arg);
      expect(executeCommandById).toHaveBeenCalledWith('markdown:toggle-preview');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggle-view mode=preview is a no-op when reading mode is already visible (idempotent)', async () => {
    await runner.runAction({ type: 'toggle-view', mode: 'preview' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(true);
    const { executeCommandById } = stubToggleEnv({ 'markdown:toggle-preview': {} });
    try {
      await fn(arg);
      expect(executeCommandById).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggle-view mode=preview falls back to editor:toggle-preview on older builds', async () => {
    await runner.runAction({ type: 'toggle-view', mode: 'preview' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(false);
    const { executeCommandById } = stubToggleEnv({ 'editor:toggle-preview': {} });
    try {
      await fn(arg);
      expect(executeCommandById).toHaveBeenCalledWith('editor:toggle-preview');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggle-view mode=source from reading mode → markdown:toggle-preview (exits reading)', async () => {
    await runner.runAction({ type: 'toggle-view', mode: 'source' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(true);
    const { executeCommandById } = stubToggleEnv({
      'markdown:toggle-preview': {},
      'editor:toggle-source': {},
    });
    try {
      await fn(arg);
      expect(executeCommandById).toHaveBeenCalledWith('markdown:toggle-preview');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggle-view with no usable command id → rejects naming the build problem', async () => {
    await runner.runAction({ type: 'toggle-view', mode: 'preview' });
    const { fn, arg } = await lastEvaluate();
    stubReadingView(false);
    stubToggleEnv({ 'other:cmd': {} });
    try {
      await expect(fn(arg)).rejects.toThrow('no reading-mode command found');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // ── plan 054: `highlight` — "look here" ────────────────────────────────────
  describe('highlight (plan 054)', () => {
    it('an unresolvable target fails the run naming the spec', async () => {
      // resolveClipBounds returns null for a selector that matches nothing.
      const p = mockPage();
      p.evaluate = vi.fn().mockResolvedValue(null);
      const { SceneRunner } = await import('../src/runner.js');
      const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
      await expect(r.runAction({ type: 'highlight', selector: '.no-such-panel' })).rejects.toThrow(
        'highlight target not found or not visible (selector: .no-such-panel)',
      );
    });

    it('a text target that resolves to a zero-area rect fails loudly', async () => {
      // A hidden duplicate resolves to a 0x0 rect; highlighting it would put an
      // invisible ring on screen and read as "nothing happened".
      const p = mockPage();
      p.evaluate = vi.fn().mockResolvedValue({ x: 0, y: 0, width: 0, height: 0 });
      const { SceneRunner } = await import('../src/runner.js');
      const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
      await expect(r.runAction({ type: 'highlight', text: 'Backlinks' })).rejects.toThrow(
        /highlight target not found or not visible/,
      );
    });

    it('a resolved rect reaches the spotlight module', async () => {
      const p = mockPage();
      p.evaluate = vi.fn().mockResolvedValue({ x: 5, y: 6, width: 200, height: 40 });
      const { SceneRunner } = await import('../src/runner.js');
      const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
      await r.runAction({ type: 'highlight', selector: '.backlinks-panel', duration: 900 });

      // The spotlight's own evaluate received the resolved rect verbatim.
      const call = p.evaluate.mock.calls.at(-1) as [(a: unknown) => unknown, unknown];
      expect((call[1] as { rect: unknown }).rect).toEqual({
        x: 5,
        y: 6,
        width: 200,
        height: 40,
      });
      expect((call[1] as { duration: number }).duration).toBe(900);
      expect((call[1] as { selector: string | null }).selector).toBe('.backlinks-panel');
    });

    it('defaults the duration and passes no selector for text targeting', async () => {
      const p = mockPage();
      p.evaluate = vi.fn().mockResolvedValue({ x: 1, y: 2, width: 30, height: 10 });
      const { SceneRunner } = await import('../src/runner.js');
      const { SPOTLIGHT_DEFAULT_DURATION_MS } = await import('../src/spotlight.js');
      const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
      await r.runAction({ type: 'highlight', text: 'Weekly review' });
      const call = p.evaluate.mock.calls.at(-1) as [(a: unknown) => unknown, unknown];
      expect((call[1] as { duration: number }).duration).toBe(SPOTLIGHT_DEFAULT_DURATION_MS);
      // Text targets have no selector, so the ring cannot re-track.
      expect((call[1] as { selector: string | null }).selector).toBeNull();
    });
  });

  // ── plan 053: `theme` — runtime light/dark flip ────────────────────────────
  //
  // Probed against the installed build, not assumed. `app.changeTheme(v)` is
  // `vault.setConfig('theme', v)` and takes Obsidian's config tokens —
  // 'moonstone' / 'obsidian' / 'system' — NOT 'light' / 'dark'. An
  // unrecognised value is NOT rejected: the call returns normally and the vault
  // keeps its current theme. So these tests pin two things a mock alone would
  // happily pass: the VALUE that gets sent, and that the flip is verified
  // rather than assumed (the silent-fallback failure is invisible otherwise).
  describe('theme (plan 053)', () => {
    /** A page whose class-read evaluate() returns `cls`, and applies flips. */
    function themePage(startCls: string, opts: { applyFlip?: boolean } = {}) {
      let cls = startCls;
      const p = mockPage();
      p.evaluate = vi.fn(async (_fn: unknown, arg: unknown) => {
        // The changeTheme call passes { value, mode }; the class poll passes nothing.
        if (arg && typeof arg === 'object' && 'value' in (arg as object)) {
          const { value } = arg as { value: string };
          if (opts.applyFlip !== false) {
            cls = value === 'moonstone' ? 'theme-light' : 'theme-dark';
          }
          return null;
        }
        return cls;
      });
      return p;
    }

    async function runnerFor(startCls: string, opts?: { applyFlip?: boolean }) {
      const p = themePage(startCls, opts);
      const { SceneRunner } = await import('../src/runner.js');
      return { p, r: new SceneRunner(p as unknown as Page, { showOverlays: false }) };
    }

    it('mode dark → app.changeTheme("obsidian")', async () => {
      const { p, r } = await runnerFor('theme-light');
      const changeTheme = vi.fn();
      vi.stubGlobal('window', { app: { changeTheme } });
      vi.stubGlobal('document', { body: { className: 'theme-light' } });
      try {
        await r.runAction({ type: 'theme', mode: 'dark' });
        const call = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        await call[0](call[1]);
        expect(changeTheme).toHaveBeenCalledWith('obsidian');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('mode light → app.changeTheme("moonstone")', async () => {
      const { p, r } = await runnerFor('theme-dark');
      const changeTheme = vi.fn();
      vi.stubGlobal('window', { app: { changeTheme } });
      try {
        await r.runAction({ type: 'theme', mode: 'light' });
        const call = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        await call[0](call[1]);
        expect(changeTheme).toHaveBeenCalledWith('moonstone');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('a build without app.changeTheme → rejects naming the missing API', async () => {
      const { p, r } = await runnerFor('theme-dark');
      vi.stubGlobal('window', { app: {} });
      try {
        await r.runAction({ type: 'theme', mode: 'light' });
        // The mock page does not run evaluate bodies, so execute the captured
        // callback against the stub to reach the guard it contains.
        const call = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        await expect(async () => call[0](call[1])).rejects.toThrow('no app.changeTheme()');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    // The regression this guards: changeTheme accepts garbage, returns normally,
    // and the run sails on producing a video in the wrong theme.
    it('a flip that never lands → rejects instead of silently continuing', async () => {
      const { r } = await runnerFor('theme-dark', { applyFlip: false });
      vi.stubGlobal('window', { app: { changeTheme: vi.fn() } });
      vi.stubGlobal('document', { body: { className: 'theme-dark' } });
      try {
        await expect(r.runAction({ type: 'theme', mode: 'light' })).rejects.toThrow(
          /did not switch/,
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('a confirmed flip resolves and stops polling', async () => {
      const { r } = await runnerFor('theme-dark');
      vi.stubGlobal('window', { app: { changeTheme: vi.fn() } });
      vi.stubGlobal('document', { body: { className: 'theme-light' } });
      try {
        await expect(r.runAction({ type: 'theme', mode: 'light' })).resolves.toBeUndefined();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  // ── plan 085: `theme` selects an installed community CSS theme ─────────────
  //
  // Probe-verified: `app.customCss.setTheme(name)` is the switch (it flips
  // `vault.getConfig('cssTheme')` AND loads the theme's CSS); the verify-poll
  // watches that config value. Obsidian silently ignores setTheme for an
  // unknown name, so the uninstalled case must fail BEFORE the call — these
  // tests pin the dispatch, the pre-call guard, and the verified flip.
  describe('theme with a CSS theme name (plan 085)', () => {
    /** Mock page: call 1 = installed check (plan 095: returns the RESOLVED
     *  key, not a boolean), call 2 = setTheme, call 3+ = poll. */
    function cssThemePage(
      opts: { installed?: boolean; cssTheme?: string; resolvedKey?: string } = {},
    ) {
      const p = mockPage();
      let call = 0;
      p.evaluate = vi.fn(async () => {
        call++;
        if (call === 1) return opts.installed === false ? null : (opts.resolvedKey ?? 'odr');
        return opts.cssTheme ?? 'odr';
      });
      return p;
    }

    async function runnerForPage(p: ReturnType<typeof mockPage>) {
      const { SceneRunner } = await import('../src/runner.js');
      return new SceneRunner(p as unknown as Page, { showOverlays: false });
    }

    it('dispatches app.customCss.setTheme(name) and verifies the cssTheme flip', async () => {
      const setTheme = vi.fn();
      vi.stubGlobal('window', { app: { customCss: { themes: { odr: {} }, setTheme } } });
      const p = cssThemePage({ cssTheme: 'odr' });
      try {
        const r = await runnerForPage(p);
        await expect(r.runAction({ type: 'theme', theme: 'odr' })).resolves.toBeUndefined();
        // The mock page does not run evaluate bodies — execute the setTheme
        // callback against the stub to prove what gets called.
        const call = p.evaluate.mock.calls[1] as [(a: unknown) => unknown, unknown];
        await call[0](call[1]);
        expect(setTheme).toHaveBeenCalledWith('odr');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('an uninstalled theme name → rejects BEFORE the silent no-op', async () => {
      const setTheme = vi.fn();
      vi.stubGlobal('window', { app: { customCss: { themes: {}, setTheme } } });
      const p = cssThemePage({ installed: false });
      try {
        const r = await runnerForPage(p);
        await expect(r.runAction({ type: 'theme', theme: 'ghost' })).rejects.toThrow(
          /"ghost" is not installed/,
        );
        expect(p.evaluate.mock.calls).toHaveLength(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('a build without app.customCss.setTheme → rejects naming the missing API', async () => {
      const p = cssThemePage();
      vi.stubGlobal('window', { app: {} });
      try {
        const r = await runnerForPage(p);
        await r.runAction({ type: 'theme', theme: 'odr' });
        const call = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        await expect(async () => call[0](call[1])).rejects.toThrow('no app.customCss.setTheme()');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('a flip that never lands → rejects naming the theme', async () => {
      vi.stubGlobal('window', { app: { customCss: { themes: { odr: {} }, setTheme: vi.fn() } } });
      const p = cssThemePage({ cssTheme: 'default' });
      try {
        const r = await runnerForPage(p);
        await expect(r.runAction({ type: 'theme', theme: 'odr' })).rejects.toThrow(
          /did not switch/,
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('an action with neither mode nor theme → rejects as a no-op (Invariant 6)', async () => {
      const p = cssThemePage();
      const r = await runnerForPage(p);
      await expect(r.runAction({ type: 'theme' })).rejects.toThrow(/does nothing/);
      expect(p.evaluate.mock.calls).toHaveLength(0);
    });

    // ── plan 095: setup installs community themes under the index's
    // CANONICAL name, so the runtime switch must resolve (ci) too ──────────
    it('plan 095: a case-mismatched name resolves to the installed key and switches to it', async () => {
      const setTheme = vi.fn();
      vi.stubGlobal('window', { app: { customCss: { themes: { Minimal: {} }, setTheme } } });
      const p = cssThemePage({ resolvedKey: 'Minimal', cssTheme: 'Minimal' });
      try {
        const r = await runnerForPage(p);
        await expect(r.runAction({ type: 'theme', theme: 'minimal' })).resolves.toBeUndefined();
        // Execute the real evaluate bodies: call 1 resolves the installed key
        // (ci match against the stubbed themes map), call 2 switches to the
        // RESOLVED key — not the typed string.
        const check = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        expect(await check[0](check[1])).toBe('Minimal');
        const call = p.evaluate.mock.calls[1] as [(a: unknown) => unknown, unknown];
        await call[0](call[1]);
        expect(setTheme).toHaveBeenCalledWith('Minimal');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('plan 095: kebab-slug input matches the installed display name', async () => {
      const setTheme = vi.fn();
      vi.stubGlobal('window', {
        app: { customCss: { themes: { 'Shimmering Focus': {} }, setTheme } },
      });
      const p = cssThemePage({ resolvedKey: 'Shimmering Focus', cssTheme: 'Shimmering Focus' });
      try {
        const r = await runnerForPage(p);
        await expect(
          r.runAction({ type: 'theme', theme: 'shimmering-focus' }),
        ).resolves.toBeUndefined();
        const check = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        expect(await check[0](check[1])).toBe('Shimmering Focus');
        const call = p.evaluate.mock.calls[1] as [(a: unknown) => unknown, unknown];
        await call[0](call[1]);
        expect(setTheme).toHaveBeenCalledWith('Shimmering Focus');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('plan 095: an uninstalled name still throws is-not-installed before setTheme', async () => {
      const setTheme = vi.fn();
      vi.stubGlobal('window', { app: { customCss: { themes: { Minimal: {} }, setTheme } } });
      const p = cssThemePage({ installed: false });
      try {
        const r = await runnerForPage(p);
        await expect(r.runAction({ type: 'theme', theme: 'ghost' })).rejects.toThrow(
          /"ghost" is not installed/,
        );
        expect(setTheme).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  // ── plan 096: `toggle-plugin` — enable/disable a staged plugin ────────────
  // Probe-verified 2026-10-09: app.plugins.manifests lists staged-but-disabled
  // plugins on this build, so resolution is manifests ∪ loaded. Enable uses
  // the plan-036-proven gate+loadPlugin path; the poll watches the LOADED set.
  describe('toggle-plugin (plan 096)', () => {
    /** Mock page: call 1 = resolve (key or null), call 2 = load/unload,
     *  call 3+ = loaded poll. `executeResolve` runs the real body instead. */
    function togglePage(opts: {
      resolved: string | null;
      loaded?: boolean;
      executeResolve?: boolean;
    }) {
      const p = mockPage();
      let call = 0;
      p.evaluate = vi.fn(async (fn: unknown, arg: unknown) => {
        call++;
        if (call === 1) {
          return opts.executeResolve ? (fn as (a: unknown) => unknown)(arg) : opts.resolved;
        }
        if (call === 2) return undefined;
        return opts.loaded ?? false;
      });
      return p;
    }

    async function runnerForToggle(p: ReturnType<typeof mockPage>) {
      const { SceneRunner } = await import('../src/runner.js');
      return new SceneRunner(p as unknown as Page, { showOverlays: false });
    }

    it('enable: staged → sets the localStorage gate and awaits loadPlugin', async () => {
      const loadPlugin = vi.fn().mockResolvedValue(undefined);
      const setItem = vi.fn();
      vi.stubGlobal('window', { app: { appId: 'test-app', plugins: { loadPlugin } } });
      vi.stubGlobal('localStorage', { setItem });
      const p = togglePage({ resolved: 'dataview', loaded: true });
      try {
        const r = await runnerForToggle(p);
        await expect(
          r.runAction({ type: 'toggle-plugin', plugin: 'dataview', enabled: true }),
        ).resolves.toBeUndefined();
        // Execute the real act body against the stub — the gate + loadPlugin
        // path is the plan-036-proven one, not enablePluginAndSave.
        const act = p.evaluate.mock.calls[1] as [(a: unknown) => unknown, unknown];
        await act[0](act[1]);
        expect(setItem).toHaveBeenCalledWith('enable-plugin-test-app', 'true');
        expect(loadPlugin).toHaveBeenCalledWith('dataview');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('disable: loaded → awaits disablePlugin; poll returns once absent', async () => {
      const disablePlugin = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('window', { app: { plugins: { disablePlugin } } });
      const p = togglePage({ resolved: 'dataview', loaded: false });
      try {
        const r = await runnerForToggle(p);
        await expect(
          r.runAction({ type: 'toggle-plugin', plugin: 'dataview', enabled: false }),
        ).resolves.toBeUndefined();
        const act = p.evaluate.mock.calls[1] as [(a: unknown) => unknown, unknown];
        await act[0](act[1]);
        expect(disablePlugin).toHaveBeenCalledWith('dataview');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('un-staged plugin → rejects with is not staged in this vault', async () => {
      const p = togglePage({ resolved: null });
      const r = await runnerForToggle(p);
      await expect(
        r.runAction({ type: 'toggle-plugin', plugin: 'ghost', enabled: true }),
      ).rejects.toThrow(/"ghost" is not staged in this vault/);
      // Only the resolve ran — no act, no poll.
      expect(p.evaluate.mock.calls).toHaveLength(1);
    });

    it('resolution is case-insensitive (DataView → dataview, real body)', async () => {
      vi.stubGlobal('window', {
        app: { plugins: { manifests: { dataview: {} }, plugins: {} } },
      });
      const p = togglePage({ resolved: 'dataview', executeResolve: true, loaded: true });
      try {
        const r = await runnerForToggle(p);
        // runAction executes the REAL resolve body against the stub: the ci
        // match on manifests resolves 'DataView' → 'dataview' and the action
        // completes (poll sees it loaded).
        await expect(
          r.runAction({ type: 'toggle-plugin', plugin: 'DataView', enabled: true }),
        ).resolves.toBeUndefined();
        // Re-execute the captured body for the remaining resolution paths.
        const resolve = p.evaluate.mock.calls[0] as [(a: unknown) => unknown, unknown];
        expect(await resolve[0]('DataView')).toBe('dataview');
        // Loaded-only fallback: a plugin whose manifest is absent still
        // resolves from the loaded set.
        vi.stubGlobal('window', {
          app: { plugins: { manifests: {}, plugins: { canvas: {} } } },
        });
        expect(await resolve[0]('canvas')).toBe('canvas');
        // Staged nowhere → null (the guard turns that into the loud error).
        vi.stubGlobal('window', { app: { plugins: { manifests: {}, plugins: {} } } });
        expect(await resolve[0]('ghost')).toBe(null);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('a build without app.plugins → rejects naming the missing API', async () => {
      vi.stubGlobal('window', { app: {} });
      const p = togglePage({ resolved: null, executeResolve: true });
      try {
        const r = await runnerForToggle(p);
        // The real resolve body runs inside runAction and throws loudly.
        await expect(
          r.runAction({ type: 'toggle-plugin', plugin: 'dataview', enabled: true }),
        ).rejects.toThrow('exposes no app.plugins');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('the loaded set never changes → rejects naming the plugin and the gate', async () => {
      vi.stubGlobal('window', { app: { appId: 'a', plugins: { loadPlugin: vi.fn() } } });
      vi.stubGlobal('localStorage', { setItem: vi.fn() });
      const p = togglePage({ resolved: 'dataview', loaded: false });
      try {
        const r = await runnerForToggle(p);
        await expect(
          r.runAction({ type: 'toggle-plugin', plugin: 'dataview', enabled: true }),
        ).rejects.toThrow(/"dataview" did not load within 5s/);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  it('focus-sidebar right → expands when collapsed, collapses when expanded', async () => {
    await runner.runAction({ type: 'focus-sidebar', side: 'right' });
    const { fn, arg } = await lastEvaluate();

    const expand = vi.fn();
    const collapse = vi.fn();
    vi.stubGlobal('window', {
      app: {
        workspace: {
          leftSplit: { collapsed: true, expand, collapse },
          rightSplit: { collapsed: true, expand, collapse },
        },
      },
    });
    try {
      await fn(arg);
      expect(expand).toHaveBeenCalled(); // collapsed → expand
      expand.mockClear();

      // Second run against an expanded split: collapse instead
      (
        window as unknown as { app: { workspace: { rightSplit: { collapsed: boolean } } } }
      ).app.workspace.rightSplit.collapsed = false;
      await fn(arg);
      expect(collapse).toHaveBeenCalled();
      expect(expand).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('open-panel → setViewState + revealLeaf on right leaf', async () => {
    await runner.runAction({ type: 'open-panel', panel: 'backlink' });
    const { fn, arg } = await lastEvaluate();
    const setViewState = vi.fn().mockResolvedValue(undefined);
    const revealLeaf = vi.fn();
    vi.stubGlobal('window', {
      app: { workspace: { getRightLeaf: vi.fn(() => ({ setViewState })), revealLeaf } },
    });
    try {
      await fn(arg);
      expect(setViewState).toHaveBeenCalledWith({ type: 'backlink', active: true });
      expect(revealLeaf).toHaveBeenCalled(); // collapsed-split reveal (real-world fix)
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('focus-editor → click .cm-editor', async () => {
    await runner.runAction({ type: 'focus-editor' });
    expect(page.locator).toHaveBeenCalled();
  });

  // Plan 051: caret positioning. Without `position` the caret follows the
  // focus click (measured: line 6 of a 9-line note), which is how typing into a
  // seeded note demoted a callout. With `position`, Obsidian's Editor API
  // moves it deterministically.
  it('focus-editor with no position sends NO caret payload (default is byte-identical)', async () => {
    await runner.runAction({ type: 'focus-editor' });
    const caretCalls = page.evaluate.mock.calls.filter(
      (c: unknown[]) => String(c[0]).indexOf('setCursor') !== -1,
    );
    expect(caretCalls).toHaveLength(0);
  });

  it("focus-editor position:'end' passes 'end' to the caret dispatch", async () => {
    await runner.runAction({ type: 'focus-editor', position: 'end' });
    const call = page.evaluate.mock.calls.find(
      (c: unknown[]) => String(c[0]).indexOf('setCursor') !== -1,
    );
    expect(call).toBeDefined();
    expect(call![1]).toBe('end');
  });

  it("focus-editor position:'start' passes 'start' to the caret dispatch", async () => {
    await runner.runAction({ type: 'focus-editor', position: 'start' });
    const call = page.evaluate.mock.calls.find(
      (c: unknown[]) => String(c[0]).indexOf('setCursor') !== -1,
    );
    expect(call![1]).toBe('start');
  });

  it("focus-editor position:'end' fails loudly when no editor is visible", async () => {
    const p = mockPage();
    const node = p.locator() as unknown as { first: () => { isVisible: () => Promise<boolean> } };
    node.first().isVisible = vi.fn().mockResolvedValue(false);
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await expect(r.runAction({ type: 'focus-editor', position: 'end' } as Action)).rejects.toThrow(
      /position:'end'.*needs a visible editor/,
    );
  });

  it('focus-editor with no position stays silent when no editor is visible (unchanged)', async () => {
    const p = mockPage();
    const node = p.locator() as unknown as { first: () => { isVisible: () => Promise<boolean> } };
    node.first().isVisible = vi.fn().mockResolvedValue(false);
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await expect(r.runAction({ type: 'focus-editor' } as Action)).resolves.toBeUndefined();
  });

  // The line/ch arithmetic — executed, not just asserted on the seam. Measured
  // against real Obsidian 2026-10-03: setCursor(lineCount-1, getLine(last).length)
  // lands the caret after the final character, and the seeded callout survives
  // typing there.
  it('caret dispatch: start → (0,0), end → last line and its length', async () => {
    await runner.runAction({ type: 'focus-editor', position: 'end' });
    const call = page.evaluate.mock.calls.find(
      (c: unknown[]) => String(c[0]).indexOf('setCursor') !== -1,
    )!;
    const caret = vi.fn();
    const editor = {
      setCursor: caret,
      lineCount: vi.fn(() => 9),
      getLine: vi.fn((n: number) => (n === 8 ? 'Last line.' : '')),
    };
    vi.stubGlobal('window', { app: { workspace: { activeEditor: { editor } } } });
    try {
      const fn = call[0] as (pos: string) => Promise<void> | void;
      await fn(call[1]);
      expect(caret).toHaveBeenCalledWith(8, 'Last line.'.length);
      await fn('start');
      expect(caret).toHaveBeenCalledWith(0, 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('caret dispatch: an active view without setCursor fails loudly', async () => {
    await runner.runAction({ type: 'focus-editor', position: 'end' });
    const call = page.evaluate.mock.calls.find(
      (c: unknown[]) => String(c[0]).indexOf('setCursor') !== -1,
    )!;
    const fn = call[0] as (pos: string) => Promise<void> | void;
    vi.stubGlobal('window', { app: { workspace: { activeEditor: {} } } });
    try {
      // The callback throws synchronously; Playwright surfaces that as a
      // rejected evaluate promise, so wrap it the same way.
      await expect(Promise.resolve().then(() => fn(call[1]))).rejects.toThrow(
        /exposes no editor\.setCursor/,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('open-file → evaluate opens the vault file in a leaf', async () => {
    const file = { basename: 'Note' };
    const openLeaf = { openFile: vi.fn().mockResolvedValue(undefined) };
    const getLeaf = vi.fn(() => openLeaf);
    vi.stubGlobal('window', {
      app: { vault: { getFiles: vi.fn(() => [file]) }, workspace: { getLeaf } },
    });
    try {
      await runner.runAction({ type: 'open-file', name: 'Note' });
      const [fn, arg] = page.evaluate.mock.calls[0];
      await fn(arg); // execute the captured browser body (TEST-04 pattern)
      expect(getLeaf).toHaveBeenCalledWith(false);
      expect(openLeaf.openFile).toHaveBeenCalledWith(file);
      expect(page.waitForSelector).toHaveBeenCalledWith(
        '.workspace-leaf.mod-active .cm-editor, .workspace-leaf.mod-active .markdown-source-view',
        { timeout: 10_000 },
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Plan 021: composite actions — assert the observable pipeline, not the body text.
  it('open-and-focus: opens the file, settles 300ms, then clicks the active editor', async () => {
    const file = { basename: 'Note' };
    const openLeaf = { openFile: vi.fn().mockResolvedValue(undefined) };
    vi.stubGlobal('window', {
      app: {
        vault: { getFiles: vi.fn(() => [file]) },
        workspace: { getLeaf: vi.fn(() => openLeaf) },
      },
    });
    try {
      await runner.runAction({ type: 'open-and-focus', name: 'Note' });

      // openFile: vault lookup + leaf.openFile, then wait for the editor surface
      const [openFn, openArg] = page.evaluate.mock.calls[0];
      await openFn(openArg);
      expect(openLeaf.openFile).toHaveBeenCalledWith(file);
      expect(page.waitForSelector).toHaveBeenCalledWith(
        '.workspace-leaf.mod-active .cm-editor, .workspace-leaf.mod-active .markdown-source-view',
        { timeout: 10_000 },
      );

      // openFile's 500ms settle precedes the composite's own 300ms settle
      const timeouts = page.waitForTimeout.mock.calls.map((c: unknown[]) => c[0]);
      expect(timeouts).toContain(500);
      expect(timeouts).toContain(300);
      expect(page.waitForTimeout.mock.invocationCallOrder[timeouts.indexOf(500)]).toBeLessThan(
        page.waitForTimeout.mock.invocationCallOrder[timeouts.indexOf(300)],
      );

      // focusActiveEditor clicks the first visible editor selector
      expect(page.locator).toHaveBeenCalledWith('.workspace-leaf.mod-active .cm-editor');
      const editor = page.locator('.workspace-leaf.mod-active .cm-editor').first();
      expect(editor.isVisible).toHaveBeenCalled();
      expect(editor.click).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('type-in-file: opens + focuses the file, then types the text with the delay', async () => {
    const file = { basename: 'Note' };
    const openLeaf = { openFile: vi.fn().mockResolvedValue(undefined) };
    vi.stubGlobal('window', {
      app: {
        vault: { getFiles: vi.fn(() => [file]) },
        workspace: { getLeaf: vi.fn(() => openLeaf) },
      },
    });
    try {
      await runner.runAction({ type: 'type-in-file', name: 'Note', text: 'hi', delay: 20 });

      const [openFn, openArg] = page.evaluate.mock.calls[0];
      await openFn(openArg);
      expect(openLeaf.openFile).toHaveBeenCalledWith(file);
      const timeouts = page.waitForTimeout.mock.calls.map((c: unknown[]) => c[0]);
      expect(timeouts).toContain(500); // openFile settle
      expect(timeouts).toContain(300); // composite settle
      expect(timeouts).toContain(100); // post-focus beat
      expect(page.locator).toHaveBeenCalledWith('.workspace-leaf.mod-active .cm-editor');
      expect(page.keyboard.type).toHaveBeenCalledWith('hi', { delay: 20 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fill → locator.fill', async () => {
    await runner.runAction({ type: 'fill', selector: 'input', text: 'val' });
    expect(page.locator).toHaveBeenCalledWith('input');
  });

  it('select → locator.selectOption', async () => {
    await runner.runAction({ type: 'select', selector: 'select', value: 'v' });
    expect(page.locator).toHaveBeenCalledWith('select');
  });

  it('plan 088: fill target not found throws (no silent timeout)', async () => {
    const node = page.locator('input').filter({ visible: true }).first();
    node.isVisible.mockResolvedValue(false);
    await expect(runner.runAction({ type: 'fill', selector: 'input', text: 'v' })).rejects.toThrow(
      /fill target not found or not visible \(selector: input\)/,
    );
    expect(node.fill).not.toHaveBeenCalled();
  });

  it('plan 088: select target not found throws (no silent timeout)', async () => {
    const node = page.locator('select').filter({ visible: true }).first();
    node.isVisible.mockResolvedValue(false);
    await expect(
      runner.runAction({ type: 'select', selector: 'select', value: 'v' }),
    ).rejects.toThrow(/select target not found or not visible \(selector: select\)/);
    expect(node.selectOption).not.toHaveBeenCalled();
  });

  it('overlay-show skipped when showOverlays=false', async () => {
    const n = page.evaluate.mock.calls.length;
    await runner.runAction({ type: 'overlay-show', text: 'X' });
    expect(page.evaluate.mock.calls.length).toBe(n);
  });

  it('overlay-show calls evaluate when showOverlays=true', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: true });
    await r.runAction({ type: 'overlay-show', text: 'Ctrl+S' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  // Plan 101: `style` rides the evaluate payload untouched; --no-overlay
  // still skips (covered unedited by 'overlay-show skipped' above).
  it('overlay-show with style passes it to the evaluate payload', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: true });
    await r.runAction({ type: 'overlay-show', text: 'X', style: { fontSize: 28 } });
    const call = page.evaluate.mock.calls.at(-1) as [(a: unknown) => unknown, unknown];
    expect(call[1]).toMatchObject({ style: { fontSize: 28 } });
  });

  it('cursor-hide → evaluate', async () => {
    await runner.runAction({ type: 'cursor-hide' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('screenshot → page.screenshot', async () => {
    await runner.runAction({ type: 'screenshot', name: 'test' });
    expect(page.screenshot).toHaveBeenCalled();
  });

  // Plan 030: stable capture ids and the captures collector. Plan 031 extends
  // each entry with capture metadata (format, pixel dims, density, clip target).
  it('screenshot with id → <id>.png, recorded in captures', async () => {
    await runner.runAction({ type: 'screenshot', name: 'dashboard', id: 'dashboard-view' });
    const [call] = page.screenshot.mock.calls as Array<[{ path: string }]>;
    expect(call[0].path.endsWith('dashboard-view.png')).toBe(true);
    expect(runner.captures).toEqual([
      {
        id: 'dashboard-view',
        name: 'dashboard',
        file: 'dashboard-view.png',
        format: 'png',
        width: 1280,
        height: 720,
        density: 1,
        clipSelector: null,
      },
    ]);
  });

  it('screenshot without id → numbered NNN-name.png (byte-identical naming), id null in captures', async () => {
    await runner.runAction({ type: 'screenshot', name: 'first' });
    await runner.runAction({ type: 'screenshot', name: 'second' });
    const paths = (page.screenshot.mock.calls as Array<[{ path: string }]>).map((c) => c[0].path);
    expect(paths[0].endsWith('000-first.png')).toBe(true);
    expect(paths[1].endsWith('001-second.png')).toBe(true);
    expect(runner.captures).toEqual([
      {
        id: null,
        name: 'first',
        file: '000-first.png',
        format: 'png',
        width: 1280,
        height: 720,
        density: 1,
        clipSelector: null,
      },
      {
        id: null,
        name: 'second',
        file: '001-second.png',
        format: 'png',
        width: 1280,
        height: 720,
        density: 1,
        clipSelector: null,
      },
    ]);
  });

  it('transition → waitForTimeout(duration * 1000)', async () => {
    await runner.runAction({ type: 'transition', style: 'fade', duration: 2 });
    expect(page.waitForTimeout).toHaveBeenCalledWith(2000);
  });

  it('wait-for selector → locator.filter({ visible: true }).first().waitFor', async () => {
    await runner.runAction({ type: 'wait-for', selector: '.loaded', timeout: 5000 });
    expect(page.locator).toHaveBeenCalledWith('.loaded');
    const locator = page.locator.mock.results.at(-1).value;
    expect(locator.filter).toHaveBeenCalledWith({ visible: true });
    const waitFor = locator.filter.mock.results[0].value.first.mock.results[0].value.waitFor;
    expect(waitFor).toHaveBeenCalledWith({ state: 'visible', timeout: 5000 });
  });

  it('wait-for selector defaults to a 10s visible-state timeout', async () => {
    await runner.runAction({ type: 'wait-for', selector: '.loaded' });
    const locator = page.locator.mock.results.at(-1).value;
    const waitFor = locator.filter.mock.results[0].value.first.mock.results[0].value.waitFor;
    expect(waitFor).toHaveBeenCalledWith({ state: 'visible', timeout: 10_000 });
  });

  it('wait-for selector propagates waitFor timeout rejections', async () => {
    const locator = page.locator('.loaded'); // same mock object runAction will receive
    locator.filter.mockImplementationOnce(() => ({
      first: vi.fn().mockReturnValue({
        waitFor: vi.fn().mockRejectedValue(new Error('Timeout 5000ms exceeded')),
      }),
    }));
    await expect(
      runner.runAction({ type: 'wait-for', selector: '.loaded', timeout: 5000 }),
    ).rejects.toThrow('Timeout 5000ms exceeded');
  });

  // Plan 036: the fn string is normalized (definitions wrapped into an
  // invocation) and the timeout lands in the OPTIONS slot (third arg) — the
  // old call passed `{ timeout }` in the arg slot, so every wait used
  // Playwright's 30s default.
  it('wait-for fn → waitForFunction(fn, undefined, { timeout })', async () => {
    await runner.runAction({ type: 'wait-for', fn: '() => true', timeout: 5000 });
    expect(page.waitForFunction).toHaveBeenCalledWith('(() => true)()', undefined, {
      timeout: 5000,
    });
  });

  it('wait-for fn: definition-style fn string is wrapped into an invocation', async () => {
    await runner.runAction({
      type: 'wait-for',
      fn: '() => { return document.body.dataset.ready === "1"; }',
    });
    // The old code passed the definition string through: Playwright evaluated
    // it to a Function object (always truthy) and the wait passed instantly.
    expect(page.waitForFunction).toHaveBeenCalledWith(
      '(() => { return document.body.dataset.ready === "1"; })()',
      undefined,
      { timeout: 10_000 },
    );
  });

  it('wait-for fn: default timeout 10_000 lands in the options slot', async () => {
    await runner.runAction({ type: 'wait-for', fn: 'window.app' });
    expect(page.waitForFunction).toHaveBeenCalledWith('window.app', undefined, {
      timeout: 10_000,
    });
  });

  it('wait-for fn: IIFE strings pass through unchanged', async () => {
    const iife = '(async () => { if (!window.ok) throw new Error("not ready"); })()';
    await runner.runAction({ type: 'wait-for', fn: iife, timeout: 2500 });
    expect(page.waitForFunction).toHaveBeenCalledWith(iife, undefined, { timeout: 2500 });
  });

  // --- Additional action tests ---

  it('hover → moveCursorToElement', async () => {
    // Fixture resolves a position so the happy path runs (plan 014 throws on
    // unresolvable targets; this test asserts resolution, not the skip).
    page.evaluate = vi.fn(async () => ({ x: 10, y: 20 }));
    await runner.runAction({ type: 'hover', selector: '.btn' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('click with text → mouse.click at resolved coords', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const p = mockPage();
    p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await r.runAction({
      type: 'click',
      text: 'Review pull request',
      selector: '.task-list-item-checkbox',
    });
    expect(p.mouse.click).toHaveBeenCalledWith(42, 88);
    expect(p.locator).not.toHaveBeenCalled();
  });

  it('click with selector only → locator.click (unchanged path)', async () => {
    await runner.runAction({ type: 'click', selector: '.btn' });
    expect(page.locator).toHaveBeenCalledWith('.btn');
  });

  it('mouse-move (linear) → moveCursor + mouse.move', async () => {
    await runner.runAction({ type: 'mouse-move', x: 100, y: 200, movement: 'linear' });
    expect(page.mouse.move).toHaveBeenCalledWith(100, 200, { steps: 10 });
  });

  it('mouse-move (natural default) → shared path consumed by cursor and mouse', async () => {
    await runner.runAction({ type: 'mouse-move', x: 100, y: 200 });
    // Natural path: mouse.move with steps: 1 for each point of the shared path;
    // the LAST point must be the target coordinates (ARCH-02 shared PathPoint[]).
    expect(page.mouse.move).toHaveBeenCalled();
    const lastMove = page.mouse.move.mock.calls[page.mouse.move.mock.calls.length - 1];
    expect(lastMove[0]).toBe(100);
    expect(lastMove[1]).toBe(200);
  });

  // PERF-07 (plan 017): cursor animation and real mouse run concurrently
  // over ONE points array — count parity proves neither recomputes the path.
  it('natural move: cursor pts and mouse moves share the same path', async () => {
    await runner.runAction({ type: 'mouse-move', x: 100, y: 200 });
    const ptsCall = page.evaluate.mock.calls.find(
      (c: unknown[]) => c[1] && typeof c[1] === 'object' && 'pts' in (c[1] as object),
    );
    expect(ptsCall).toBeDefined();
    const pts = (ptsCall![1] as { pts: Array<{ x: number; y: number }> }).pts;
    expect(pts.length).toBeGreaterThanOrEqual(2);
    expect(pts.at(-1)).toEqual({ x: 100, y: 200 });
    // mouse paced once per point
    expect(page.mouse.move).toHaveBeenCalledTimes(pts.length);
    const moves = page.mouse.move.mock.calls;
    expect(moves[0][0]).toBe(pts[0].x);
    expect(moves[0][1]).toBe(pts[0].y);
    expect(moves.at(-1)![0]).toBe(100);
  });

  // Plan 021: the movement state machine — move-cursor-to consumes and
  // advances cursorX/cursorY, so a second path starts where the first ended.
  it('move-cursor-to (coords) → shared pts start at the current cursor origin, end at the target', async () => {
    await runner.runAction({ type: 'move-cursor-to', x: 320, y: 240 });
    const lastMove = page.mouse.move.mock.calls.at(-1);
    expect(lastMove[0]).toBe(320); // the real mouse ends on the target coords
    expect(lastMove[1]).toBe(240);

    let ptsCall = page.evaluate.mock.calls.find(
      (c: unknown[]) => c[1] && typeof c[1] === 'object' && 'pts' in (c[1] as object),
    );
    expect(ptsCall).toBeDefined();
    let pts = (ptsCall![1] as { pts: Array<{ x: number; y: number }> }).pts;
    expect(pts[0]).toEqual({ x: 0, y: 0 }); // cursorX/cursorY start invariant
    expect(pts.at(-1)).toEqual({ x: 320, y: 240 });

    // Second move continues from the previous target, not from (0,0).
    await runner.runAction({ type: 'move-cursor-to', x: 400, y: 100 });
    ptsCall = page.evaluate.mock.calls.findLast(
      (c: unknown[]) => c[1] && typeof c[1] === 'object' && 'pts' in (c[1] as object),
    );
    pts = (ptsCall![1] as { pts: Array<{ x: number; y: number }> }).pts;
    expect(pts[0]).toEqual({ x: 320, y: 240 });
    expect(pts.at(-1)).toEqual({ x: 400, y: 100 });
  });

  // Plan 021: mouse-click happy path — highlight annotated with the button,
  // then the real mouse clicks the same coords.
  it('mouse-click (coords) → click highlight at the coords, then mouse.click with the button', async () => {
    await runner.runAction({ type: 'mouse-click', x: 55, y: 66 });
    const highlight = page.evaluate.mock.calls.find(
      (c: unknown[]) => (c[1] as { clickPrefix?: string })?.clickPrefix === 'odr-click',
    );
    expect(highlight).toBeDefined();
    expect(highlight![1]).toEqual({ x: 55, y: 66, button: 'left', clickPrefix: 'odr-click' });
    expect(page.mouse.click).toHaveBeenCalledWith(55, 66, { button: 'left' });
  });

  // The ripple and dot must render CENTERED on the click point even when the
  // cursor stylesheet (with the keyframes) was never injected — stills mode and
  // --no-cursor skip injectCursor, so the centering has to be inline.
  it('click-highlight elements are centered on the click point without the cursor stylesheet', async () => {
    const elements: Array<{ style: Record<string, string> }> = [];
    vi.stubGlobal('document', {
      createElement: vi.fn(() => {
        const el = { style: {} as Record<string, string> };
        elements.push(el);
        return el;
      }),
      body: { appendChild: vi.fn() },
      head: { appendChild: vi.fn() },
    });
    vi.stubGlobal('setTimeout', vi.fn());
    try {
      await runner.runAction({ type: 'mouse-click', x: 55, y: 66 });
      const highlight = page.evaluate.mock.calls.find(
        (c: unknown[]) => (c[1] as { clickPrefix?: string })?.clickPrefix === 'odr-click',
      );
      const [fn, arg] = highlight!;
      await (fn as (a: unknown) => unknown)(arg); // execute the captured body
      const [ripple, dot] = elements;
      expect(highlight).toBeDefined();
      // A plain-object style stub keeps cssText unparsed — assert the inline
      // declarations that center the elements on the click point.
      expect(ripple.style.cssText).toContain('left: 55px');
      expect(ripple.style.cssText).toContain('top: 66px');
      expect(ripple.style.cssText).toContain('transform: translate(-50%, -50%)');
      expect(ripple.style.cssText).toContain('width: 40px');
      expect(dot.style.cssText).toContain('left: 55px');
      expect(dot.style.cssText).toContain('top: 66px');
      expect(dot.style.cssText).toContain('transform: translate(-50%, -50%)');
      expect(dot.style.cssText).toContain('width: 8px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('mouse-click button right → green highlight button and right mouse.click', async () => {
    await runner.runAction({ type: 'mouse-click', x: 10, y: 20, button: 'right' });
    const highlight = page.evaluate.mock.calls.find(
      (c: unknown[]) => (c[1] as { clickPrefix?: string })?.clickPrefix === 'odr-click',
    );
    expect(highlight![1]).toMatchObject({ button: 'right' });
    expect(page.mouse.click).toHaveBeenCalledWith(10, 20, { button: 'right' });
  });

  // Plan 038: stills mode suppresses the click ripple (R6.1 of the stills
  // requirements) — the ripple is transient recorder feedback that would bake
  // into a still depending on capture latency. The real click still executes;
  // only the chrome is gated off. The non-stills tests above are the
  // counter-case and run unedited.
  describe('stills mode (stillsOnly: true)', () => {
    function stillsRunner(p: unknown) {
      // lazy import in beforeEach already cached the module
      return import('../src/runner.js').then(
        ({ SceneRunner }) =>
          new SceneRunner(p as unknown as Page, { showOverlays: false, stillsOnly: true }),
      );
    }

    function findHighlight(calls: unknown[][]) {
      return calls.find((c) => (c[1] as { clickPrefix?: string })?.clickPrefix === 'odr-click');
    }

    it('click (text) → no highlight evaluate, real mouse.click still happens', async () => {
      const p = mockPage();
      p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
      const r = await stillsRunner(p);
      await r.runAction({
        type: 'click',
        text: 'Review pull request',
        selector: '.task-list-item-checkbox',
      });
      expect(findHighlight(p.evaluate.mock.calls)).toBeUndefined();
      expect(p.mouse.click).toHaveBeenCalledWith(42, 88);
    });

    it('right-click (selector) → no highlight evaluate, locator.click still happens', async () => {
      const p = mockPage();
      p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
      const r = await stillsRunner(p);
      await r.runAction({ type: 'right-click', selector: '.btn' });
      expect(findHighlight(p.evaluate.mock.calls)).toBeUndefined();
      expect(p.locator('.btn').first().click).toHaveBeenCalledWith(
        expect.objectContaining({ button: 'right' }),
      );
    });

    it('mouse-click → no highlight evaluate, mouse.click still called with coords and button', async () => {
      const p = mockPage();
      const r = await stillsRunner(p);
      await r.runAction({ type: 'mouse-click', x: 55, y: 66, button: 'right' });
      expect(findHighlight(p.evaluate.mock.calls)).toBeUndefined();
      expect(p.mouse.click).toHaveBeenCalledWith(55, 66, { button: 'right' });
    });
  });

  it('mouse-move with selector that resolves null throws (plan 014 fail fast)', async () => {
    await expect(
      runner.runAction({ type: 'mouse-move', selector: '.ghost' } as unknown as Action),
    ).rejects.toThrow(/mouse-move target not found or not visible/);
  });

  it('dblclick → click with clickCount 2', async () => {
    await runner.runAction({ type: 'dblclick', selector: '.btn' });
    expect(page.locator).toHaveBeenCalled();
  });

  it('scroll → evaluate scrollBy', async () => {
    await runner.runAction({ type: 'scroll', selector: '.el', direction: 'down' });
    expect(page.locator).toHaveBeenCalledWith('.el');
  });

  it('scroll-to → scrollIntoViewIfNeeded', async () => {
    await runner.runAction({ type: 'scroll-to', selector: '.el' });
    expect(page.locator).toHaveBeenCalledWith('.el');
  });

  it('right-click → click with button right', async () => {
    await runner.runAction({ type: 'right-click', selector: '.el' });
    expect(page.locator).toHaveBeenCalledWith('.el');
  });

  it('evaluate → page.evaluate (plain expression passed through)', async () => {
    await runner.runAction({ type: 'evaluate', fn: 'document.title' });
    expect(page.evaluate).toHaveBeenCalledWith('document.title');
  });

  // Plan 036: definition-style evaluate strings are invoked (the body actually
  // runs) instead of evaluating to a truthy Function object.
  it('evaluate: definition-style fn is wrapped into an invocation', async () => {
    await runner.runAction({ type: 'evaluate', fn: '() => 42' });
    expect(page.evaluate).toHaveBeenCalledWith('(() => 42)()');
  });

  it('evaluate: IIFE strings pass through unchanged', async () => {
    const iife = '(async () => { window.touched = true; })()';
    await runner.runAction({ type: 'evaluate', fn: iife });
    expect(page.evaluate).toHaveBeenCalledWith(iife);
  });

  it('drag → locator.dragTo', async () => {
    await runner.runAction({ type: 'drag', from: '.a', to: '.b' });
    expect(page.locator).toHaveBeenCalledWith('.a');
  });

  // Plan 021: coordinate drag — the mouse pipeline in order.
  it('drag with coordinate endpoints → mouse down, path move, up in order', async () => {
    await runner.runAction({ type: 'drag', from: { x: 10, y: 20 }, to: { x: 200, y: 80 } });
    expect(page.mouse.move).toHaveBeenCalledWith(10, 20, { steps: 1 });
    expect(page.mouse.move).toHaveBeenCalledWith(200, 80, { steps: 10 });
    expect(page.mouse.down).toHaveBeenCalledTimes(1);
    expect(page.mouse.up).toHaveBeenCalledTimes(1);
    const downAt = page.mouse.down.mock.invocationCallOrder[0];
    const lastMoveAt = page.mouse.move.mock.invocationCallOrder.at(-1)!;
    const upAt = page.mouse.up.mock.invocationCallOrder[0];
    expect(downAt).toBeLessThan(lastMoveAt); // grab before dragging
    expect(upAt).toBeGreaterThan(lastMoveAt); // release after arriving
  });

  it('cursor-show → evaluate', async () => {
    await runner.runAction({ type: 'cursor-show' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  // --- Title/end card tests ---

  it('displayTitleCard injects the title-card DOM overlay', async () => {
    type StubEl = {
      id: string;
      style: { setProperty: ReturnType<typeof vi.fn>; cssText: string };
      children: StubEl[];
      textContent: string;
      appendChild: (c: StubEl) => void;
    };
    const appended: StubEl[] = [];
    const createElement = vi.fn(() => {
      const el: StubEl = {
        id: '',
        style: { setProperty: vi.fn(), cssText: '' },
        children: [],
        textContent: '',
        appendChild: (c: StubEl) => el.children.push(c),
      };
      return el;
    });
    vi.stubGlobal('document', {
      createElement,
      body: { appendChild: (el: StubEl) => appended.push(el) },
    });
    try {
      await runner.displayTitleCard({ text: 'Hello', subtitle: 'World', duration: 2 });
      const [fn, arg] = page.evaluate.mock.calls[0];
      await fn(arg); // execute the captured browser body (TEST-04 pattern)

      expect(appended).toHaveLength(1);
      const card = appended[0];
      expect(card.id).toBe('odr-title-card');
      const [h1, p] = card.children;
      expect(h1.textContent).toBe('Hello');
      expect(p.textContent).toBe('World');
      // accent color goes through CSSOM setProperty (DESIGN.md: CSS vars first)
      expect(h1.style.setProperty).toHaveBeenCalledWith(
        'color',
        expect.stringContaining('text-accent'),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('displayTitleCard does not wait', async () => {
    await runner.displayTitleCard({ text: 'Test' });
    expect(page.waitForTimeout).not.toHaveBeenCalled();
  });

  it('waitForTitleCard waits for duration', async () => {
    await runner.waitForTitleCard({ text: 'Test', duration: 2 });
    expect(page.waitForTimeout).toHaveBeenCalledWith(2000);
  });

  it('waitForTitleCard defaults to 3s', async () => {
    await runner.waitForTitleCard({ text: 'Test' });
    expect(page.waitForTimeout).toHaveBeenCalledWith(3000);
  });

  it('showEndCard displays card and waits', async () => {
    await runner.showEndCard({ text: 'End', duration: 1 });
    expect(page.evaluate).toHaveBeenCalled();
    expect(page.waitForTimeout).toHaveBeenCalledWith(1000);
  });

  it('displayTitleCard does not self-remove; waitForTitleCard owns removal (OBS-5)', async () => {
    await runner.displayTitleCard({ text: 'X', duration: 1 });
    const createFn = page.evaluate.mock.calls.at(-1)![0];
    // creation must NOT schedule its own removal (that clock started too early)
    expect(String(createFn)).not.toContain('remove()');

    await runner.waitForTitleCard({ text: 'X', duration: 1 });
    expect(page.waitForTimeout).toHaveBeenCalledWith(1000);
    const waitFn = String(page.evaluate.mock.calls.at(-1)![0]);
    expect(waitFn).toMatch(/getElementById\(["']odr-title-card["']\)/);
    expect(waitFn).toContain('remove()');
  });

  // CORR-05: fail fast on typos and incomplete mouse actions
  it('unknown action type throws', async () => {
    await expect(runner.runAction({ type: 'clik' } as unknown as Action)).rejects.toThrow(
      /Unknown action type "clik"/,
    );
  });

  it('mouse-move without target throws', async () => {
    await expect(runner.runAction({ type: 'mouse-move' } as unknown as Action)).rejects.toThrow(
      /mouse-move requires/,
    );
  });

  it('mouse-click without coordinates throws', async () => {
    await expect(runner.runAction({ type: 'mouse-click' } as unknown as Action)).rejects.toThrow(
      /mouse-click requires x and y/,
    );
  });

  // CORR-01: --no-cursor gates cursor injection in init()
  it('init skips cursor injection when showCursor is false', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const p = {
      evaluate: vi.fn().mockResolvedValue(null),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
    };
    const r = new SceneRunner(p as never, { showOverlays: false, showCursor: false });
    await r.init();
    expect(p.evaluate).not.toHaveBeenCalled(); // no overlay, no cursor inject

    const r2 = new SceneRunner(p as never, { showOverlays: false });
    await r2.init();
    expect(p.evaluate).toHaveBeenCalled(); // default → cursor injected
    const args = JSON.stringify(p.evaluate.mock.calls[0]);
    expect(args).toContain('odr-cursor');
  });

  // --- CORR-03: fail fast on unresolvable targets (plan 014) ---
  // (default mock page returns null from evaluate → resolution fails)

  it('click with text target not found throws', async () => {
    await expect(
      runner.runAction({ type: 'click', text: 'Ghost' } as unknown as Action),
    ).rejects.toThrow(/click target not found or not visible/);
  });

  it('hover target not found throws', async () => {
    await expect(
      runner.runAction({ type: 'hover', text: 'Ghost' } as unknown as Action),
    ).rejects.toThrow(/hover target not found or not visible/);
  });

  it('drag with unresolvable endpoint throws', async () => {
    await expect(
      runner.runAction({ type: 'drag', from: 'Gone', to: { x: 10, y: 10 } } as unknown as Action),
    ).rejects.toThrow(/drag endpoint not resolved \(from: MISSING/);
  });

  it('move-cursor-to target not found throws', async () => {
    await expect(
      runner.runAction({ type: 'move-cursor-to', text: 'Ghost' } as unknown as Action),
    ).rejects.toThrow(/move-cursor-to target not found or not visible/);
  });

  it('wait-for without any condition throws', async () => {
    await expect(runner.runAction({ type: 'wait-for' } as unknown as Action)).rejects.toThrow(
      /wait-for requires selector, text, or fn/,
    );
  });

  // CORR-07: scroll honors amount (200px × amount) — scrolls via locator.evaluate
  // (plan 052: the node now comes from the visible-first chain, not `.first()`)
  it('scroll passes amount into the evaluate', async () => {
    await runner.runAction({
      type: 'scroll',
      selector: '.el',
      direction: 'down',
      amount: 3,
    } as unknown as Action);
    const locatorChain = page.locator.mock.results.at(-1).value;
    const visibleEl = locatorChain.filter.mock.results.at(-1).value.first.mock.results.at(-1).value;
    expect(visibleEl.evaluate.mock.calls.at(-1)[1]).toEqual({ dir: 'down', amount: 3 });
  });

  // Plan 052: pointer actions must take the first VISIBLE match. Obsidian keeps
  // hidden duplicates mounted (reading mode's source view renders invisible
  // copies of tables/callouts/checkboxes), and a plain `.first()` targets one of
  // those — Playwright then stalls on the actionability check and the action
  // fails on an element the viewer can plainly see. The seam is the same
  // `filter({ visible: true })` idiom `wait-for` already uses (plan 033).
  it('selector pointer actions resolve through filter({ visible: true }).first()', async () => {
    for (const action of [
      { type: 'click', selector: '.btn' },
      { type: 'right-click', selector: '.btn' },
      { type: 'dblclick', selector: '.btn' },
      { type: 'scroll-to', selector: '.btn' },
      { type: 'scroll', selector: '.btn', direction: 'down' },
      { type: 'type', selector: '.btn', text: 'hi' },
      { type: 'fill', selector: '.field', text: 'value' },
      { type: 'select', selector: '.dropdown', value: 'dark' },
      { type: 'drag', from: '.a', to: '.b' },
    ]) {
      vi.clearAllMocks();
      await runner.runAction(action as unknown as Action);
      const locatorChain = page.locator.mock.results.at(-1).value;
      expect(locatorChain.filter, `${action.type} must filter to visible`).toHaveBeenCalledWith({
        visible: true,
      });
      expect(locatorChain.filter.mock.results.at(-1).value.first).toHaveBeenCalled();
      // …and the plain first-match chain must NOT be used any more.
      expect(locatorChain.first).not.toHaveBeenCalled();
    }
  });

  // PERF-02: delay knobs are tunable; zero config removes padding entirely
  it('actionDelay/sceneDelay: zero config → waitForTimeout(0), no default padding', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, {
      showOverlays: false,
      actionDelay: 0,
      sceneDelay: 0,
    });
    await r.runScene({ id: 's1', name: 'S', actions: [{ type: 'wait', ms: 1 }] });
    const timeouts = page.waitForTimeout.mock.calls.map((c: unknown[]) => c[0]);
    expect(timeouts).toContain(1); // the wait action itself
    expect(timeouts).toContain(0); // action + scene delays are 0
    expect(timeouts).not.toContain(300);
    expect(timeouts).not.toContain(1000);
  });
});

// ── Plan 031: screenshot capture upgrade ────────────────────────────────────

describe('plan 031: computeClipRect (pure clip math)', () => {
  let computeClipRect: (
    bounds: { x: number; y: number; width: number; height: number } | null,
    viewport: { width: number; height: number },
    padding?: number | { top?: number; bottom?: number; left?: number; right?: number },
  ) => { x: number; y: number; width: number; height: number };
  const vp = { width: 1280, height: 720 };

  beforeAll(async () => {
    ({ computeClipRect } = await import('../src/runner.js'));
  });

  it('null bounds → the full viewport rect', () => {
    expect(computeClipRect(null, vp)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(computeClipRect(null, vp, 25)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });

  it('uniform padding expands the rect', () => {
    expect(computeClipRect({ x: 100, y: 100, width: 300, height: 200 }, vp, 10)).toEqual({
      x: 90,
      y: 90,
      width: 320,
      height: 220,
    });
  });

  it('per-edge padding mirrors BackgroundPadding semantics', () => {
    expect(
      computeClipRect({ x: 100, y: 100, width: 300, height: 200 }, vp, {
        top: 5,
        bottom: 15,
        left: 20,
        right: 0,
      }),
    ).toEqual({ x: 80, y: 95, width: 320, height: 220 });
  });

  it('clamps at the top/left viewport edges — never negative', () => {
    expect(computeClipRect({ x: 2, y: 3, width: 50, height: 50 }, vp, 8)).toEqual({
      x: 0,
      y: 0,
      width: 60,
      height: 61,
    });
  });

  it('clamps at the bottom/right viewport edges', () => {
    expect(computeClipRect({ x: 1240, y: 700, width: 60, height: 60 }, vp, 8)).toEqual({
      x: 1232,
      y: 692,
      width: 48,
      height: 28,
    });
  });

  it('clamps on all four edges at once when the rect covers the viewport', () => {
    expect(computeClipRect({ x: 0, y: 0, width: 1280, height: 720 }, vp, 100)).toEqual({
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
    });
  });
});

describe('plan 031: screenshot capture upgrade', () => {
  let tmpDir: string;
  let page: any;
  let runner: any;

  beforeEach(async () => {
    page = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    runner = new SceneRunner(page, { showOverlays: false, outputDir: tmpDir });
  });

  /**
   * Minimal PNG: signature + IHDR chunk whose data starts with the big-endian
   * width/height — exactly what the runner's density gate parses (byte 16).
   */
  function pngBytes(width: number, height: number): Buffer {
    const buf = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
    buf.writeUInt32BE(13, 8); // IHDR data length
    buf.write('IHDR', 12, 'ascii');
    buf.writeUInt32BE(width, 16);
    buf.writeUInt32BE(height, 20);
    return buf;
  }

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-runner-031-'));
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('no-target capture: full-viewport clip, no type/quality keys, <id>.png', async () => {
    const p = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false, outputDir: tmpDir });
    await r.runAction({ type: 'screenshot', name: 'shot', id: 'full-shot' } as Action);
    const [call] = p.screenshot.mock.calls as Array<[Record<string, unknown>]>;
    expect(call[0].clip).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(call[0].type).toBeUndefined();
    expect(call[0].quality).toBeUndefined();
    expect(call[0].scale).toBeUndefined();
    expect(String(call[0].path).endsWith('full-shot.png')).toBe(true);
  });

  it('selector clip: the resolved element rect is passed as clip', async () => {
    const p = mockPage();
    p.evaluate = vi.fn().mockResolvedValue({ x: 10, y: 20, width: 300, height: 200 });
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false, outputDir: tmpDir });
    await r.runAction({
      type: 'screenshot',
      name: 'clip',
      id: 'clipped',
      selector: '.panel',
    } as Action);
    const [call] = p.screenshot.mock.calls as Array<[Record<string, unknown>]>;
    expect(call[0].clip).toEqual({ x: 10, y: 20, width: 300, height: 200 });
    expect(String(call[0].path).endsWith('clipped.png')).toBe(true);
    expect(r.captures[0]).toMatchObject({
      id: 'clipped',
      clipSelector: '.panel',
      width: 300,
      height: 200,
      density: 1,
    });
  });

  it('clip + padding 8: rect expanded then clamped at the viewport edge', async () => {
    const p = mockPage();
    // Near the top edge: padding pushes x/y negative → clamped to 0
    p.evaluate = vi.fn().mockResolvedValue({ x: 2, y: 3, width: 50, height: 50 });
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false, outputDir: tmpDir });
    await r.runAction({
      type: 'screenshot',
      name: 'pad',
      selector: '.near-edge',
      padding: 8,
    } as unknown as Action);
    const [call] = p.screenshot.mock.calls as Array<[Record<string, unknown>]>;
    expect(call[0].clip).toEqual({ x: 0, y: 0, width: 60, height: 61 });
    expect(r.captures[0]).toMatchObject({ clipSelector: '.near-edge', width: 60, height: 61 });
  });

  it('unresolvable clip target rejects with the fail-fast message naming the selector', async () => {
    // default mockPage().evaluate resolves null → target not found
    await expect(
      runner.runAction({ type: 'screenshot', name: 'x', selector: '.ghost' } as unknown as Action),
    ).rejects.toThrow(/screenshot target not found or not visible: \.ghost/);
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('unresolvable clip target by text names the text in the error', async () => {
    await expect(
      runner.runAction({ type: 'screenshot', name: 'x', text: 'Ghost text' } as unknown as Action),
    ).rejects.toThrow(/screenshot target not found or not visible: "Ghost text"/);
  });

  it("format: 'webp', quality: 90 → type/quality args and .webp extension", async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: false, outputDir: tmpDir });
    await r.runAction({
      type: 'screenshot',
      name: 'w',
      id: 'webp-shot',
      format: 'webp',
      quality: 90,
    } as unknown as Action);
    const [call] = page.screenshot.mock.calls as Array<[Record<string, unknown>]>;
    expect(call[0].type).toBe('webp');
    expect(call[0].quality).toBe(90);
    expect(String(call[0].path).endsWith('webp-shot.webp')).toBe(true);
    expect(r.captures[0]).toMatchObject({ format: 'webp', file: 'webp-shot.webp' });
  });

  it("format: 'jpeg' → .jpg extension (documented choice), default quality 90", async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: false, outputDir: tmpDir });
    await r.runAction({
      type: 'screenshot',
      name: 'j',
      id: 'jpeg-shot',
      format: 'jpeg',
    } as unknown as Action);
    const [call] = page.screenshot.mock.calls as Array<[Record<string, unknown>]>;
    expect(call[0].type).toBe('jpeg');
    expect(call[0].quality).toBe(90);
    expect(String(call[0].path).endsWith('jpeg-shot.jpg')).toBe(true);
    expect(r.captures[0]).toMatchObject({ format: 'jpeg', file: 'jpeg-shot.jpg' });
  });

  it('invalid runtime format fails fast without capturing', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: false, outputDir: tmpDir });
    await expect(
      r.runAction({ type: 'screenshot', name: 'bad', format: 'avif' } as unknown as Action),
    ).rejects.toThrow(/screenshot format "avif" is not supported/);
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('quality out of range fails fast naming the value', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(page, { showOverlays: false, outputDir: tmpDir });
    await expect(
      r.runAction({
        type: 'screenshot',
        name: 'q',
        format: 'webp',
        quality: 250,
      } as unknown as Action),
    ).rejects.toThrow(/screenshot quality must be between 1 and 100 \(got 250\)/);
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('stillsScale 2: CDP override before capture, restore after; scale device; metadata records 2× dims', async () => {
    const p = mockPage();
    const send = vi.fn().mockResolvedValue(undefined);
    p.context = vi.fn().mockReturnValue({ newCDPSession: vi.fn().mockResolvedValue({ send }) });
    p.screenshot = vi.fn(async ({ path: fp }: { path: string }) => {
      fs.writeFileSync(fp, pngBytes(2560, 1440)); // the override "worked"
    });
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, {
      showOverlays: false,
      outputDir: tmpDir,
      stillsScale: 2,
    });
    await r.runAction({ type: 'screenshot', name: 'd', id: 'retina' } as Action);

    expect(p.screenshot).toHaveBeenCalledWith(expect.objectContaining({ scale: 'device' }));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]).toEqual([
      'Emulation.setDeviceMetricsOverride',
      { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false },
    ]);
    expect(send.mock.calls[1]).toEqual([
      'Emulation.setDeviceMetricsOverride',
      { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false },
    ]);
    // override → capture → restore ordering
    expect(send.mock.invocationCallOrder[0]).toBeLessThan(p.screenshot.mock.invocationCallOrder[0]);
    expect(send.mock.invocationCallOrder[1]).toBeGreaterThan(
      p.screenshot.mock.invocationCallOrder[0],
    );
    expect(r.captures).toEqual([
      expect.objectContaining({
        id: 'retina',
        format: 'png',
        density: 2,
        width: 2560,
        height: 1440,
      }),
    ]);
  });

  it('density fallback: gate failure logs loudly, records density 1, later captures skip the override', async () => {
    const p = mockPage();
    const send = vi.fn().mockResolvedValue(undefined);
    p.context = vi.fn().mockReturnValue({ newCDPSession: vi.fn().mockResolvedValue({ send }) });
    p.screenshot = vi.fn(async ({ path: fp }: { path: string }) => {
      fs.writeFileSync(fp, pngBytes(1280, 720)); // 1× wide → the gate fails
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, {
      showOverlays: false,
      outputDir: tmpDir,
      stillsScale: 2,
    });
    await r.runAction({ type: 'screenshot', name: 'a', id: 'first-still' } as Action);

    expect(logSpy).toHaveBeenCalledWith(
      '! 2× density unavailable on this build — falling back to 1×',
    );
    expect(r.captures[0]).toMatchObject({ density: 1, width: 1280, height: 720 });

    // Subsequent capture: no more override attempts, no scale arg
    await r.runAction({ type: 'screenshot', name: 'b', id: 'second-still' } as Action);
    expect(send).toHaveBeenCalledTimes(2); // only the first capture's override + restore
    expect((p.screenshot.mock.calls[1] as [Record<string, unknown>])[0].scale).toBeUndefined();
    expect(r.captures[1]).toMatchObject({ density: 1 });
    logSpy.mockRestore();
  });
});

describe('right-click macOS capture warning (plan 057)', () => {
  // `process.platform` is a plain property on the process object: swap it and
  // restore so both halves of the platform check are testable on any host OS.
  // (Reading the module-level IS_MAC constant would bake the host platform in
  // at import time and make the non-darwin half untestable on macOS.)
  const realPlatform = process.platform;
  const setPlatform = (value: string) => {
    Object.defineProperty(process, 'platform', { value, configurable: true });
  };

  afterEach(() => setPlatform(realPlatform));

  it('warns on darwin that the context menu is not captured, and still performs the click', async () => {
    setPlatform('darwin');
    const p = mockPage();
    p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await r.runAction({ type: 'right-click', selector: '.btn' } as Action);

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('! right-click on macOS'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('open-command-palette'));
    // The warning does not gate execution — the click still runs.
    expect(p.locator('.btn').first().click).toHaveBeenCalledWith(
      expect.objectContaining({ button: 'right' }),
    );
    logSpy.mockRestore();
  });

  it('does not warn for a plain click, even on darwin', async () => {
    setPlatform('darwin');
    const p = mockPage();
    p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await r.runAction({ type: 'click', selector: '.btn' } as Action);

    expect(logSpy).not.toHaveBeenCalled();
    expect(p.locator('.btn').first().click).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it('stays silent off darwin, and still performs the click', async () => {
    setPlatform('linux');
    const p = mockPage();
    p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await r.runAction({ type: 'right-click', selector: '.btn' } as Action);

    expect(logSpy).not.toHaveBeenCalled();
    expect(p.locator('.btn').first().click).toHaveBeenCalledWith(
      expect.objectContaining({ button: 'right' }),
    );
    logSpy.mockRestore();
  });
});

// ── Plan 091: breakpoint action ─────────────────────────────────────────────

describe('breakpoint (plan 091)', () => {
  function makeRunner(p: unknown, extra: Record<string, unknown> = {}) {
    return import('../src/runner.js').then(
      ({ SceneRunner }) => new SceneRunner(p as unknown as Page, { showOverlays: false, ...extra }),
    );
  }

  it('record run: resolves as a no-op — no pause, no page interaction', async () => {
    const p = mockPage();
    const r = await makeRunner(p);
    await r.runAction({ type: 'breakpoint', message: 'check state' } as Action);

    // No overlay injection, no evaluate chatter: the skip is silent.
    expect(p.evaluate).not.toHaveBeenCalled();
    expect(p.waitForTimeout).not.toHaveBeenCalled();
  });

  it('preview run: pauses on the on-screen Continue pill (terminal Enter is gone)', async () => {
    const p = mockPage();
    const r = await makeRunner(p, { preview: true });
    await r.runAction({ type: 'breakpoint', message: 'inspect DOM' } as Action);

    // The pill was injected with the message, awaited a click, and cleaned up:
    // evaluate calls carry the odr-breakpoint id, including the final removal.
    const evalArgs = p.evaluate.mock.calls.map((c: unknown[]) => JSON.stringify(c));
    expect(evalArgs.some((a: string) => a.includes('odr-breakpoint'))).toBe(true);
    expect(evalArgs.some((a: string) => a.includes('inspect DOM'))).toBe(true);
  });

  it('record runScene: the phantom breakpoint gets no timing row, the real actions do', async () => {
    const p = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    const r = new SceneRunner(p as unknown as Page, { showOverlays: false });
    await r.runScene({
      id: 's1',
      name: 'S',
      actions: [{ type: 'wait', ms: 5 }, { type: 'breakpoint' }],
    });

    const actionRows = r.timings.filter((t: { kind: string }) => t.kind === 'action');
    expect(actionRows).toHaveLength(1);
    expect(actionRows[0]).toMatchObject({ actionIndex: 0, type: 'wait' });
    // The breakpoint's standard trailing delay still happens (comparable timing).
    expect(p.waitForTimeout).toHaveBeenCalledWith(300);
  });

  it('waitForEnter (non-TTY stdin): resolves on EOF without hanging', async () => {
    const { waitForEnter } = await import('../src/runner.js');
    const fakeStdin = new EventEmitter() as unknown as NodeJS.ReadStream;
    (fakeStdin as unknown as { isTTY: boolean }).isTTY = false;
    const pending = waitForEnter(fakeStdin);
    fakeStdin.emit('end');
    await expect(pending).resolves.toBeUndefined();
  });
});
