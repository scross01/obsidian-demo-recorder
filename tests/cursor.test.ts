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

  // PERF-01: two-phase text targeting — textContent (no layout) must filter
  // every element BEFORE innerText (layout) runs on candidates only.
  it('text targeting: textContent filter precedes innerText in the evaluate body', async () => {
    const { resolveTargetBounds } = await import('../src/cursor.js');
    const spyPage = { evaluate: vi.fn().mockResolvedValue(null) };
    await resolveTargetBounds(spyPage as never, { text: 'Click me' });
    const src = String(spyPage.evaluate.mock.calls[0][0]);
    const textContentIdx = src.indexOf('el.textContent');
    const innerTextIdx = src.indexOf('el.innerText');
    expect(textContentIdx).toBeGreaterThan(-1);
    expect(innerTextIdx).toBeGreaterThan(-1);
    expect(textContentIdx).toBeLessThan(innerTextIdx);
  });

  // jsdom 30 does not implement innerText, so visibility semantics cannot be
  // exercised here (plan 006 P3 stop condition). These are Chromium-only —
  // un-skip in plan 009's E2E suite together with `// @vitest-environment jsdom`.
  it.skip('text targeting resolves to the visible element (Chromium-only: jsdom lacks innerText; E2E: plan 009)', async () => {
    const { resolveTargetBounds } = await import('../src/cursor.js');
    document.body.innerHTML =
      '<div id="wrap"><span id="hidden" style="visibility:hidden">Click me</span><div id="vis">Click me</div></div>';
    const spyPage = {
      evaluate: vi.fn(async (fn: (s: unknown) => unknown, spec: unknown) => fn(spec)),
    };
    const pos = await resolveTargetBounds(spyPage as never, { text: 'Click me' });
    expect(pos).not.toBeNull();
    const vis = document.getElementById('vis')!.getBoundingClientRect();
    expect(pos!.x).toBeCloseTo(vis.left + vis.width / 2, 0);
    expect(pos!.y).toBeCloseTo(vis.top + vis.height / 2, 0);
  });

  it.skip('text targeting: display:none-only match returns null (Chromium-only; E2E: plan 009)', async () => {
    const { resolveTargetBounds } = await import('../src/cursor.js');
    document.body.innerHTML = '<div id="hidden" style="display:none">Click me</div>';
    const spyPage = {
      evaluate: vi.fn(async (fn: (s: unknown) => unknown, spec: unknown) => fn(spec)),
    };
    const pos = await resolveTargetBounds(spyPage as never, { text: 'Click me' });
    expect(pos).toBeNull();
  });

  it.skip('text targeting: long document resolves target in last node (Chromium-only; E2E: plan 009)', async () => {
    const { resolveTargetBounds } = await import('../src/cursor.js');
    const nodes = Array.from({ length: 500 }, (_, i) => `<div>filler ${i}</div>`).join('');
    document.body.innerHTML = `${nodes}<div id="last">Unique target here</div>`;
    const spyPage = {
      evaluate: vi.fn(async (fn: (s: unknown) => unknown, spec: unknown) => fn(spec)),
    };
    const pos = await resolveTargetBounds(spyPage as never, { text: 'Unique target here' });
    expect(pos).not.toBeNull();
  });
});
