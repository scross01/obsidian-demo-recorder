import { describe, it, expect, vi, beforeEach } from 'vitest';

function mockPage() {
  return { evaluate: vi.fn(async () => null), waitForTimeout: vi.fn(async () => {}) };
}

describe('overlay', () => {
  let page: any;
  beforeEach(() => {
    page = mockPage();
  });

  it('injectOverlay references odr-overlay', async () => {
    const { injectOverlay } = await import('../src/overlay.js');
    await injectOverlay(page);
    expect(JSON.stringify(page.evaluate.mock.calls[0])).toContain('odr-overlay');
  });

  it('showOverlay waits duration + 300ms', async () => {
    const { showOverlay } = await import('../src/overlay.js');
    await showOverlay(page, 'Ctrl+S', 1000);
    expect(page.waitForTimeout).toHaveBeenCalledWith(1300);
  });

  it('hideOverlay/removeOverlay call evaluate', async () => {
    const { hideOverlay, removeOverlay } = await import('../src/overlay.js');
    await hideOverlay(page);
    await removeOverlay(page);
    expect(page.evaluate).toHaveBeenCalledTimes(2);
  });
});
