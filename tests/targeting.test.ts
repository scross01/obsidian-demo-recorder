// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import type { Page } from 'playwright';

/**
 * Plan 052 — selector targeting resolves the first VISIBLE match.
 *
 * Obsidian keeps hidden duplicates mounted: in reading mode the hidden
 * `.markdown-source-view` renders its own copies of tables, callouts and task
 * checkboxes, and `document.querySelector(sel)` returns one of those invisible
 * copies before the real one. Before plan 052 that produced two failure modes:
 * a null resolve ("target not found or not visible") for the DOM-side path, and
 * a Playwright actionability stall for the locator side.
 *
 * These tests execute the REAL captured `page.evaluate` callbacks against a
 * jsdom DOM — the convention established in tests/chrome-security.test.ts — so
 * the loop in the callback is the thing under test, not a re-implementation.
 * Unlike the text-targeting tests in tests/cursor.test.ts (skipped: jsdom has no
 * innerText), the selector path needs only `getBoundingClientRect()` and
 * computed visibility, both of which jsdom provides.
 */

/** Give an element a fixed rect; jsdom reports 0×0 for everything by default. */
function setRect(el: Element, rect: { x: number; y: number; width: number; height: number }): void {
  el.getBoundingClientRect = () =>
    ({
      x: rect.x,
      y: rect.y,
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
      right: rect.x + rect.width,
      bottom: rect.y + rect.height,
    }) as DOMRect;
}

/** A page whose evaluate() actually runs the callback it was handed. */
const realEvalPage = () =>
  ({
    evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => Promise.resolve(fn(arg)),
  }) as unknown as Page;

describe('plan 052: selector targeting is visible-first', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // The shape Obsidian actually produces: the hidden source view's duplicate
  // comes FIRST in document order, the reading view's real element comes second.
  const duplicateThenReal = (): void => {
    document.body.innerHTML = `
      <div class="markdown-source-view" style="display:none">
        <input class="task-list-item-checkbox">
        <table><tbody><tr><td>invisible copy</td></tr></tbody></table>
      </div>
      <div class="markdown-reading-view">
        <input class="task-list-item-checkbox">
        <table><tbody><tr><td>real</td></tr></tbody></table>
      </div>`;
    const [hidden, visible] = Array.from(
      document.querySelectorAll('.task-list-item-checkbox'),
    ) as HTMLElement[];
    setRect(hidden, { x: 0, y: 0, width: 0, height: 0 });
    setRect(visible, { x: 120, y: 40, width: 16, height: 16 });
  };

  it('resolveTargetBounds: skips a zero-rect duplicate and returns the visible match center', async () => {
    duplicateThenReal();
    const { resolveTargetBounds } = await import('../src/cursor.js');
    const pos = await resolveTargetBounds(realEvalPage(), { selector: '.task-list-item-checkbox' });
    expect(pos).not.toBeNull();
    expect(pos).toEqual({ x: 128, y: 48 }); // 120+8, 40+8 → the center of the visible box
  });

  it('resolveTargetBounds: skips a non-zero-rect element that is visibility:hidden', async () => {
    document.body.innerHTML = `
      <span id="ghost" style="visibility:hidden">dup</span>
      <span id="real">real</span>`;
    setRect(document.getElementById('ghost')!, { x: 0, y: 0, width: 50, height: 50 });
    setRect(document.getElementById('real')!, { x: 200, y: 100, width: 30, height: 10 });

    const { resolveTargetBounds } = await import('../src/cursor.js');
    const pos = await resolveTargetBounds(realEvalPage(), { selector: 'span' });
    expect(pos).toEqual({ x: 215, y: 105 });
  });

  it('resolveTargetBounds: returns null when NO match is visible (fail-fast preserved)', async () => {
    document.body.innerHTML = '<div class="ghost"></div>';
    setRect(document.querySelector('.ghost')!, { x: 0, y: 0, width: 0, height: 0 });

    const { resolveTargetBounds } = await import('../src/cursor.js');
    await expect(resolveTargetBounds(realEvalPage(), { selector: '.ghost' })).resolves.toBeNull();
  });

  it('resolveTargetBounds: offset is measured from the VISIBLE match, not the duplicate', async () => {
    duplicateThenReal();
    const { resolveTargetBounds } = await import('../src/cursor.js');
    const pos = await resolveTargetBounds(realEvalPage(), {
      selector: '.task-list-item-checkbox',
      offset: { x: 2, y: 4 },
    });
    expect(pos).toEqual({ x: 122, y: 44 }); // 120+2, 40+4
  });

  it('resolveClipBounds: screenshot clip uses the visible table, not the hidden copy', async () => {
    duplicateThenReal();
    const hiddenTable = document.querySelector('.markdown-source-view table')!;
    const realTable = document.querySelector('.markdown-reading-view table')!;
    setRect(hiddenTable, { x: 0, y: 0, width: 0, height: 0 });
    setRect(realTable, { x: 300, y: 250, width: 640, height: 180 });

    const { resolveClipBounds } = await import('../src/runner.js');
    const clip = await resolveClipBounds(realEvalPage(), { selector: 'table' });
    expect(clip).toEqual({ x: 300, y: 250, width: 640, height: 180 });
  });

  it('resolveClipBounds: null when every match is hidden (caller keeps the fail-fast error)', async () => {
    document.body.innerHTML = '<table></table>';
    setRect(document.querySelector('table')!, { x: 0, y: 0, width: 0, height: 0 });

    const { resolveClipBounds } = await import('../src/runner.js');
    await expect(resolveClipBounds(realEvalPage(), { selector: 'table' })).resolves.toBeNull();
  });
});
