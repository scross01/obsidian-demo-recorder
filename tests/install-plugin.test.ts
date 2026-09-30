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
    const press = vi.fn().mockImplementation(() =>
      pressRejects
        ? Promise.reject(new Error('press failed'))
        : Promise.resolve(undefined),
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
});
