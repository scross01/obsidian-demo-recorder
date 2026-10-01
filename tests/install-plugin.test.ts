import { describe, it, expect, vi } from 'vitest';
import type { Page } from 'playwright';

function mockPage() {
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    waitForSelector: vi.fn().mockResolvedValue(undefined),
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue({
        isVisible: vi.fn().mockResolvedValue(true),
        click: vi.fn().mockResolvedValue(undefined),
        fill: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  };
}

describe('install-plugin', () => {
  it('installPlugins returns early when pluginIds is empty', async () => {
    const { installPlugins } = await import('../src/commands/install-plugin.js');
    const page = mockPage() as any;
    await installPlugins(page, []);
    expect(page.evaluate).not.toHaveBeenCalled();
    expect(page.locator).not.toHaveBeenCalled();
  });

  it('installThemes returns early when themeIds is empty', async () => {
    const { installThemes } = await import('../src/commands/install-plugin.js');
    const page = mockPage() as any;
    await installThemes(page, []);
    expect(page.evaluate).not.toHaveBeenCalled();
    expect(page.locator).not.toHaveBeenCalled();
  });

  // CORR-08: the Escape fallback must be awaited (no floating promise).
  type FakeLocator = {
    isVisible: ReturnType<typeof vi.fn>;
    click: ReturnType<typeof vi.fn>;
    fill: ReturnType<typeof vi.fn>;
    filter: ReturnType<typeof vi.fn>;
    first: ReturnType<typeof vi.fn>;
  };

  function escapePage(pressRejects: boolean) {
    const press = vi
      .fn()
      .mockImplementation(() =>
        pressRejects ? Promise.reject(new Error('press failed')) : Promise.resolve(undefined),
      );
    const page = {
      evaluate: vi.fn().mockResolvedValue(null),
      waitForSelector: vi.fn().mockResolvedValue(null),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      waitForFunction: vi.fn().mockResolvedValue(undefined),
      keyboard: { press },
      locator: vi.fn((sel: unknown) => {
        const selector = String(sel);
        const isItem = selector.includes('.community-item');
        const isClose = selector.includes('.modal-close-button');
        const el: FakeLocator = {
          isVisible: vi.fn().mockResolvedValue(isItem || isClose),
          click: vi.fn().mockImplementation(async () => {
            if (isClose) throw new Error('close button detached');
          }),
          fill: vi.fn().mockResolvedValue(undefined),
          filter: vi.fn().mockImplementation(() => el),
          first: vi.fn().mockImplementation(() => el),
        };
        return el;
      }),
    };
    return page as unknown as Page;
  }

  it('close-button fallback: press resolves → install completes, Escape awaited', async () => {
    const { installPlugins } = await import('../src/commands/install-plugin.js');
    const page = escapePage(false);
    await installPlugins(page, ['some-plugin']);
    expect(page.keyboard.press).toHaveBeenCalledWith('Escape');
  });

  it('close-button fallback: press also rejects → still resolves (best-effort)', async () => {
    const { installPlugins } = await import('../src/commands/install-plugin.js');
    const page = escapePage(true);
    await expect(installPlugins(page, ['some-plugin'])).resolves.toBeUndefined();
    expect(page.keyboard.press).toHaveBeenCalledWith('Escape');
  });

  it('theme close-button fallback: press awaited (Escape path)', async () => {
    const { installThemes } = await import('../src/commands/install-plugin.js');
    const page = escapePage(false);
    await installThemes(page, ['some-theme']);
    expect(page.keyboard.press).toHaveBeenCalledWith('Escape');
  });

  // Plan 024: both installers share one installViaSettingsModal skeleton.
  // These tests drive the public entry points and record the locator/click
  // call sequence to pin the shared flow's structure and ordering.
  function installFlowPage(opts: { itemVisible?: boolean } = {}) {
    const itemVisible = opts.itemVisible ?? true;
    const calls: string[] = [];
    const page = {
      evaluate: vi.fn().mockResolvedValue(null),
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      waitForFunction: vi.fn().mockResolvedValue(undefined),
      keyboard: { press: vi.fn().mockResolvedValue(undefined) },
      locator: vi.fn((sel: unknown, locatorOpts?: { hasText?: string }) => {
        const selector = String(sel);
        calls.push(
          `locator:${selector}${locatorOpts?.hasText ? ` [hasText=${locatorOpts.hasText}]` : ''}`,
        );
        const el = {
          isVisible: vi.fn().mockResolvedValue(selector !== '.community-item' || itemVisible),
          click: vi.fn().mockImplementation(async () => {
            calls.push(`click:${selector}`);
          }),
          fill: vi.fn().mockImplementation(async (value: string) => {
            calls.push(`fill:${selector}:${value}`);
          }),
          filter: vi.fn().mockImplementation(() => el),
          first: vi.fn().mockImplementation(() => el),
        };
        return el;
      }),
    };
    return { page: page as unknown as Page, calls, spies: page };
  }

  it('plugin flow: settings → nav → Turn on/Browse → search → item → Install → Enable → close, in order', async () => {
    const { installPlugins } = await import('../src/commands/install-plugin.js');
    const { page, calls, spies } = installFlowPage();
    await installPlugins(page, ['demo-plugin']);

    expect(calls).toEqual([
      'locator:.vertical-tab-nav-item [hasText=Community plugins]',
      'click:.vertical-tab-nav-item',
      'locator:.mod-cta [hasText=Turn on community plugins]',
      'click:.mod-cta',
      'locator:.modal button [hasText=Browse]',
      'click:.modal button',
      'locator:.modal input[type="search"]',
      'fill:.modal input[type="search"]:demo-plugin',
      'locator:.community-item',
      'locator:.community-item-name [hasText=demo-plugin]',
      'click:.community-item',
      'locator:.mod-cta [hasText=Install]',
      'click:.mod-cta',
      'locator:.mod-cta [hasText=Enable]',
      'click:.mod-cta',
      'locator:.modal-close-button',
      'click:.modal-close-button',
    ]);
    expect(spies.waitForSelector).toHaveBeenCalledWith('.modal', { timeout: 5_000 });
    expect(spies.waitForSelector).toHaveBeenCalledWith('.mod-community-modal', { timeout: 10_000 });
    // Success poll targets the plugin Enable/Options predicate with the caller timeout
    expect(spies.waitForFunction).toHaveBeenCalledTimes(1);
    const [pred, opts] = spies.waitForFunction.mock.calls[0];
    expect(pred).toBeTypeOf('function');
    expect(opts).toEqual({ timeout: 30_000 });
    // Close happened after the flow; click resolved so no Escape fallback
    expect(spies.keyboard.press).not.toHaveBeenCalled();
  });

  it('theme flow: settings → Appearance nav → Manage branch → search → item → Install → Use/Apply → close, in order', async () => {
    const { installThemes } = await import('../src/commands/install-plugin.js');
    const { page, calls, spies } = installFlowPage();
    await installThemes(page, ['demo-theme']);

    expect(calls).toEqual([
      'locator:.vertical-tab-nav-item [hasText=Appearance]',
      'click:.vertical-tab-nav-item',
      'locator:.community-manage button, button [hasText=Manage]',
      'click:.community-manage button, button',
      'locator:.modal input[type="search"]',
      'fill:.modal input[type="search"]:demo-theme',
      'locator:.community-item',
      'locator:.community-item-name, .community-item-title [hasText=demo-theme]',
      'click:.community-item',
      'locator:.mod-cta, .install-button [hasText=Install]',
      'click:.mod-cta, .install-button',
      'locator:.mod-cta, button',
      'click:.mod-cta, button',
      'locator:.modal-close-button',
      'click:.modal-close-button',
    ]);
    // Manage branch opened the theme browser before the search
    expect(spies.waitForSelector).toHaveBeenCalledWith('.mod-community-modal', { timeout: 10_000 });
    const [pred, opts] = spies.waitForFunction.mock.calls[0];
    expect(pred).toBeTypeOf('function');
    expect(opts).toEqual({ timeout: 30_000 });
  });

  it('plugin not found: throws with the exact message and never reaches the close block', async () => {
    const { installPlugins } = await import('../src/commands/install-plugin.js');
    const { page, calls } = installFlowPage({ itemVisible: false });
    await expect(installPlugins(page, ['ghost-plugin'])).rejects.toThrow(
      'Plugin "ghost-plugin" not found in community plugins search results',
    );
    expect(calls).not.toContain('locator:.modal-close-button');
  });

  it('theme not found: throws with the exact message and never reaches the close block', async () => {
    const { installThemes } = await import('../src/commands/install-plugin.js');
    const { page, calls } = installFlowPage({ itemVisible: false });
    await expect(installThemes(page, ['ghost-theme'])).rejects.toThrow(
      'Theme "ghost-theme" not found in community themes search results',
    );
    expect(calls).not.toContain('locator:.modal-close-button');
  });
});
