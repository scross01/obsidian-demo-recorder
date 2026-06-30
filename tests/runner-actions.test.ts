import { describe, it, expect, vi, beforeEach } from 'vitest';

const IS_MAC = process.platform === 'darwin';

function mockPage() {
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    keyboard: { type: vi.fn(), press: vi.fn() },
    mouse: { click: vi.fn(), move: vi.fn() },
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue({
        click: vi.fn().mockResolvedValue(undefined),
        evaluate: vi.fn().mockResolvedValue(null),
        scrollIntoViewIfNeeded: vi.fn().mockResolvedValue(undefined),
        fill: vi.fn().mockResolvedValue(undefined),
        selectOption: vi.fn().mockResolvedValue(undefined),
        dragTo: vi.fn().mockResolvedValue(undefined),
        isVisible: vi.fn().mockResolvedValue(true),
      }),
      evaluate: vi.fn().mockResolvedValue(null),
      dragTo: vi.fn().mockResolvedValue(undefined),
    }),
    waitForSelector: vi.fn().mockResolvedValue(null),
    waitForFunction: vi.fn().mockResolvedValue(null),
    screenshot: vi.fn().mockResolvedValue(undefined),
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

  it('command → evaluate (app.commands)', async () => {
    await runner.runAction({ type: 'command', id: 'app:reload' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('open-command-palette → Meta+p / Control+p', async () => {
    await runner.runAction({ type: 'open-command-palette' });
    expect(page.keyboard.press).toHaveBeenCalledWith(IS_MAC ? 'Meta+p' : 'Control+p');
  });

  it('open-switcher → Meta+o / Control+o', async () => {
    await runner.runAction({ type: 'open-switcher' });
    expect(page.keyboard.press).toHaveBeenCalledWith(IS_MAC ? 'Meta+o' : 'Control+o');
  });

  it('toggle-view → evaluate', async () => {
    await runner.runAction({ type: 'toggle-view' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('focus-sidebar right → evaluate (toggle-right-sidebar)', async () => {
    await runner.runAction({ type: 'focus-sidebar', side: 'right' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('open-panel → evaluate (setViewState on right leaf)', async () => {
    await runner.runAction({ type: 'open-panel', panel: 'backlink' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('focus-editor → click .cm-editor', async () => {
    await runner.runAction({ type: 'focus-editor' });
    expect(page.locator).toHaveBeenCalled();
  });

  it('open-file → evaluate (vault + workspace)', async () => {
    await runner.runAction({ type: 'open-file', name: 'Note' });
    expect(page.evaluate).toHaveBeenCalled();
    const fn = page.evaluate.mock.calls[0][0];
    expect(fn.toString()).toContain('getFiles');
    expect(fn.toString()).toContain('openFile');
  });

  it('fill → locator.fill', async () => {
    await runner.runAction({ type: 'fill', selector: 'input', text: 'val' });
    expect(page.locator).toHaveBeenCalledWith('input');
  });

  it('select → locator.selectOption', async () => {
    await runner.runAction({ type: 'select', selector: 'select', value: 'v' });
    expect(page.locator).toHaveBeenCalledWith('select');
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

  it('cursor-hide → evaluate', async () => {
    await runner.runAction({ type: 'cursor-hide' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('screenshot → page.screenshot', async () => {
    await runner.runAction({ type: 'screenshot', name: 'test' });
    expect(page.screenshot).toHaveBeenCalled();
  });

  it('transition → waitForTimeout(duration * 1000)', async () => {
    await runner.runAction({ type: 'transition', style: 'fade', duration: 2 });
    expect(page.waitForTimeout).toHaveBeenCalledWith(2000);
  });

  it('wait-for selector → waitForSelector', async () => {
    await runner.runAction({ type: 'wait-for', selector: '.loaded', timeout: 5000 });
    expect(page.waitForSelector).toHaveBeenCalledWith('.loaded', { timeout: 5000 });
  });

  it('wait-for fn → waitForFunction', async () => {
    await runner.runAction({ type: 'wait-for', fn: '() => true', timeout: 5000 });
    expect(page.waitForFunction).toHaveBeenCalled();
  });

  // --- Additional action tests ---

  it('hover → moveCursorToElement', async () => {
    await runner.runAction({ type: 'hover', selector: '.btn' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  it('click with text → mouse.click at resolved coords', async () => {
    const { SceneRunner } = await import('../src/runner.js');
    const p = mockPage();
    p.evaluate = vi.fn(async () => ({ x: 42, y: 88 }));
    const r = new SceneRunner(p, { showOverlays: false });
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

  it('mouse-move (natural default) → moveCursorNatural + moveMouseNatural', async () => {
    await runner.runAction({ type: 'mouse-move', x: 100, y: 200 });
    // Natural path uses mouse.move with steps: 1 for each bezier point
    expect(page.mouse.move).toHaveBeenCalled();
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

  it('evaluate → page.evaluate', async () => {
    await runner.runAction({ type: 'evaluate', fn: '() => 42' });
    expect(page.evaluate).toHaveBeenCalledWith('() => 42');
  });

  it('drag → locator.dragTo', async () => {
    await runner.runAction({ type: 'drag', from: '.a', to: '.b' });
    expect(page.locator).toHaveBeenCalledWith('.a');
  });

  it('cursor-show → evaluate', async () => {
    await runner.runAction({ type: 'cursor-show' });
    expect(page.evaluate).toHaveBeenCalled();
  });

  // --- Title/end card tests ---

  it('displayTitleCard injects DOM overlay', async () => {
    await runner.displayTitleCard({ text: 'Hello', subtitle: 'World', duration: 2 });
    expect(page.evaluate).toHaveBeenCalled();
    const fn = page.evaluate.mock.calls[0][0];
    expect(fn.toString()).toContain('odr-title-card');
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

  it('displayTitleCard removes overlay after duration', async () => {
    await runner.displayTitleCard({ text: 'X', duration: 1 });
    const fn = page.evaluate.mock.calls[0][0];
    expect(fn.toString()).toContain('remove()');
  });
});
