import { describe, it, expect, vi, beforeEach } from 'vitest';

function mockPage() {
  return {
    evaluate: vi.fn(async () => null),
    waitForTimeout: vi.fn(async () => undefined),
  };
}

describe('cursor', () => {
  let page: any;
  beforeEach(() => {
    page = mockPage();
  });

  it('injectCursor references odr-cursor', async () => {
    const { injectCursor } = await import('../src/cursor.js');
    await injectCursor(page);
    expect(JSON.stringify(page.evaluate.mock.calls[0])).toContain('odr-cursor');
  });

  it('moveCursor sets position', async () => {
    const { moveCursor } = await import('../src/cursor.js');
    await moveCursor(page, 150, 250);
    expect(page.evaluate.mock.calls[0][1]).toEqual({ x: 150, y: 250 });
  });

  it('moveCursorToElement returns center', async () => {
    page = { evaluate: vi.fn(async () => ({ x: 200, y: 150 })) };
    const { moveCursorToElement } = await import('../src/cursor.js');
    expect(await moveCursorToElement(page, { selector: '.target' })).toEqual({ x: 200, y: 150 });
  });

  it('moveCursorToElement accepts text spec', async () => {
    page = { evaluate: vi.fn(async () => ({ x: 50, y: 60 })) };
    const { moveCursorToElement } = await import('../src/cursor.js');
    expect(await moveCursorToElement(page, { text: 'Review pull request' })).toEqual({
      x: 50,
      y: 60,
    });
    const arg = page.evaluate.mock.calls[0][1];
    expect(arg).toEqual({ selector: undefined, text: 'Review pull request', offset: undefined });
  });

  it('moveCursorToElement accepts text + descendant selector', async () => {
    page = { evaluate: vi.fn(async () => ({ x: 10, y: 20 })) };
    const { moveCursorToElement } = await import('../src/cursor.js');
    expect(
      await moveCursorToElement(page, {
        text: 'Review pull request',
        selector: '.task-list-item-checkbox',
      }),
    ).toEqual({ x: 10, y: 20 });
    const arg = page.evaluate.mock.calls[0][1];
    expect(arg.selector).toBe('.task-list-item-checkbox');
  });

  it('showClickHighlight uses odr-click prefix', async () => {
    const { showClickHighlight } = await import('../src/cursor.js');
    await showClickHighlight(page, 100, 100, 'left');
    expect(JSON.stringify(page.evaluate.mock.calls[0])).toContain('odr-click');
  });

  it('hideCursor/showCursor/removeCursor call evaluate', async () => {
    const { hideCursor, showCursor, removeCursor } = await import('../src/cursor.js');
    await hideCursor(page);
    await showCursor(page);
    await removeCursor(page);
    expect(page.evaluate).toHaveBeenCalledTimes(3);
  });
});
