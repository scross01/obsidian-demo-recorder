import { Page } from 'playwright';

/**
 * Target specification shared by all targeting actions (click, hover,
 * move-cursor-to, ...). Resolution precedence:
 *   - `text` (+ optional `scope` ancestor + optional `selector` descendant):
 *     find the smallest visible element whose text contains `text`, searching
 *     only within the `scope` container (default: whole document); if `selector`
 *     is given, target the first descendant of that element matching `selector`.
 *   - `selector` only: standard CSS lookup — first **visible** match (plan 052),
 *     not the first DOM match.
 */
export interface TargetSpec {
  selector?: string;
  text?: string;
  scope?: string;
  offset?: { x: number; y: number };
}

/**
 * Resolve the target position of a targeting action without moving the cursor.
 * Returns the final {x,y} the cursor will land on, or null if not found.
 *
 * The body is inlined as an anonymous function passed to page.evaluate and
 * must not REFERENCE helpers from module scope: esbuild/tsx wraps such
 * references in a `__name(...)` call, and `__name` is undefined in the browser
 * context, so the evaluation would fail. Declarations *inside* the callback
 * are safe — see `function frame` in `src/cursor-dom.ts`; this body keeps free
 * of both.
 */
export async function resolveTargetBounds(
  page: Page,
  spec: TargetSpec,
): Promise<{ x: number; y: number } | null> {
  return page.evaluate((s: TargetSpec) => {
    const ox = s.offset ? s.offset.x : 0;
    const oy = s.offset ? s.offset.y : 0;
    const useOffset = !!s.offset;

    if (s.text) {
      const root: Element = (s.scope && document.querySelector(s.scope)) || document.body;
      // Smallest visible element whose text contains `s.text` — most
      // specific match wins (a task line beats the editor, a link beats its
      // paragraph).
      // Two-phase check (PERF-01): textContent first — no layout, cheap on
      // every element; innerText only for candidates that already matched,
      // preserving the rendered-text semantics (hidden text excluded).
      let best: HTMLElement | null = null;
      let bestArea = Infinity;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const el = node as HTMLElement;
        const raw = el.textContent ?? '';
        if (!raw || raw.indexOf(s.text) === -1) continue;
        const t = el.innerText ?? '';
        if (t.indexOf(s.text) === -1) continue;
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        if (area > 0 && area < bestArea) {
          bestArea = area;
          best = el;
        }
      }
      if (best) {
        let target: Element = best;
        if (s.selector) {
          const desc = best.querySelector(s.selector);
          if (desc) target = desc;
        }
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return {
            x: useOffset ? rect.left + ox : rect.left + rect.width / 2,
            y: useOffset ? rect.top + oy : rect.top + rect.height / 2,
          };
        }
      }
      return null;
    }
    if (s.selector) {
      // Visible-first (plan 052). Obsidian keeps hidden duplicates mounted:
      // in reading mode the hidden `.markdown-source-view` renders its own
      // zero-size copies of tables, callouts and checkboxes, so the FIRST DOM
      // match is routinely an invisible copy — a plain querySelector then
      // returns null (or the cursor walks to something the viewer cannot see)
      // even though a visible match exists further down.
      //
      // The rule matches Playwright's own `visible` filter used by `wait-for`
      // (plan 033) and by the pointer paths in src/runner.ts, so all three
      // resolve the SAME element: a non-empty rect AND computed visibility.
      // Disagreement between the DOM path and the locator path would be worse
      // than either bug — the cursor would go to one element while the click
      // landed on another.
      const matches = document.querySelectorAll(s.selector);
      for (let i = 0; i < matches.length; i++) {
        const target = matches[i];
        if (!(target instanceof HTMLElement)) continue;
        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (getComputedStyle(target).visibility === 'hidden') continue;
        return {
          x: useOffset ? rect.left + ox : rect.left + rect.width / 2,
          y: useOffset ? rect.top + oy : rect.top + rect.height / 2,
        };
      }
    }
    return null;
  }, spec);
}

/**
 * Resolve the target position of a move-cursor-to action without moving.
 * Returns the final {x,y} the cursor will land on.
 */
export async function resolveCursorTarget(
  page: Page,
  spec: TargetSpec,
): Promise<{ x: number; y: number } | null> {
  return resolveTargetBounds(page, spec);
}

export async function moveCursorToElement(
  page: Page,
  spec: TargetSpec,
): Promise<{ x: number; y: number } | null> {
  const pos = await resolveTargetBounds(page, spec);
  if (pos) {
    await page.evaluate(
      ({ x, y }) => {
        const cursor = document.getElementById('odr-cursor');
        if (cursor) {
          cursor.style.opacity = '1';
          cursor.style.left = `${x}px`;
          cursor.style.top = `${y}px`;
        }
      },
      { x: pos.x, y: pos.y },
    );
  }
  return pos;
}
