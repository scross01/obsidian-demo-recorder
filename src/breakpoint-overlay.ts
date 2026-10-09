import { Page } from 'playwright';
import { makeBreakpointDraggable } from './overlay-drag.js';

/**
 * The breakpoint resume surface (plan 091 rev. 2026-10-08).
 *
 * Original resume was "press Enter in the terminal" — the editor's spawned
 * preview never has interactive stdin, and which forces the user back to the
 * CLI while their eyes are on Obsidian. The resume is now an on-screen
 * **Continue** button rendered by the page itself: a fixed, top-right pill
 * that is draggable (pointer-capture drag, clamped to viewport) so the user
 * can move it out of the way. The demo content lives in the workspace below
 * and the keyboard overlay is bottom-center, so top-right collides with nothing.
 *
 * It is still chrome, never demo content: the id is namespaced, the element
 * is removed before the promise resolves, and nothing in the workspace DOM is
 * touched — the same contract the cursor/keyboard overlays already follow
 * (plan-090 pattern; DESIGN.md chrome rules: theme variables first).
 */

const BREAKPOINT_ID = 'odr-breakpoint';

/**
 * Show the Continue button and resolve when it is clicked. The listener is
 * registered through `page.exposeFunction`-free one-shot binding: the click
 * resolves the injected promise directly in the page, and a poll on the
 * Node side (250 ms) detects completion — no serialization pitfalls, no
 * dangling bindings. `message` (the action's `message` field) renders inside
 * the pill so the pause says WHY it stopped.
 */
export async function showBreakpointOverlay(page: Page, message?: string): Promise<void> {
  await page.evaluate(
    ({ id, label }: { id: string; label: string }) => {
      document.getElementById(id)?.remove();
      // Render an on-screen pill (chrome only — never demo DOM). The text is
      // the action's message, or "Breakpoint" when no message is set.
      const wrap = document.createElement('div');
      wrap.id = id;
      wrap.style.cssText = `
        position: fixed;
        top: 14px;
        right: 14px;
        z-index: 2147483647;
        display: flex;
        align-items: center;
        gap: 12px;
        font-family: var(--font-interface, -apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', sans-serif);
        color: var(--text-normal, #dadada);
        background: color-mix(in srgb, var(--background-primary, #1f1f1f) 92%, transparent);
        border: 1px solid var(--background-modifier-border, #333);
        border-radius: 10px;
        padding: 10px 16px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
      `;
      const text = document.createElement('span');
      text.style.cssText =
        'font-size: 13px; opacity: 0.95; user-select: none; white-space: nowrap;';
      text.textContent = label;
      const btn = document.createElement('button');
      btn.textContent = 'Continue ▸';
      btn.style.cssText = `
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: grab;
        color: var(--text-on-accent, #1a1a1a);
        background: var(--interactive-accent, #7c3aed);
        border: none;
        border-radius: 6px;
        padding: 6px 14px;
      `;
      btn.id = `${id}-btn`;
      wrap.appendChild(text);
      wrap.appendChild(btn);
      document.body.appendChild(wrap);
    },
    {
      id: BREAKPOINT_ID,
      label: message ? message : 'Breakpoint',
    },
  );

  // Drag behaviour lives in ONE place (overlay-drag.ts) so the pill can't end
  // up with two competing pointer-capture bindings (double-speed drag).
  await makeBreakpointDraggable(page);

  // One-shot click → remove + resolve. The click handler lives entirely in
  // the page (evaluate promise); Node polls for the button's removal.
  await page.evaluate(
    (id: string) =>
      new Promise<void>((resolve) => {
        const btn = document.getElementById(`${id}-btn`);
        const wrap = document.getElementById(id);
        btn?.addEventListener('click', () => {
          wrap?.remove();
          resolve();
        });
      }),
    BREAKPOINT_ID,
  );

  await page.evaluate((id: string) => document.getElementById(id)?.remove(), BREAKPOINT_ID);
}

/** Remove the pill if a run is torn down mid-pause. */
export async function hideBreakpointOverlay(page: Page): Promise<void> {
  await page.evaluate((id: string) => document.getElementById(id)?.remove(), BREAKPOINT_ID);
}
