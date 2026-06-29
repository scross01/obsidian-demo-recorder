import { describe, it, expect, vi } from 'vitest';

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
});
