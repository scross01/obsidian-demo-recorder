import { Page } from 'playwright';
import { makeBreakpointDraggable } from './overlay-drag.js';

/**
 * The breakpoint resume surface (plan 091 rev. 2026-10-08).
 *
 * The original resume was "press Enter in the terminal" — which the editor's
 * spawned preview never has (piped stdin), and which forces the user back to
 * the CLI while their eyes are on Obsidian. The resume is now a **Continue
 * button rendered by the page itself**: a fixed, top-right pill (the demo
 * content lives in the workspace below and the keyboard overlay is bottom-
 * center, so top-right collides with nothing), `pointer-events: auto` only on
 * the button.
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
      // Make the pill draggable so the user can move it out of the way.
      try {
        (window as any).__odr_breakpointDrag ??= (() => {
          const pill = document.getElementById(id);
          if (!pill) return;
          let dragging = false;
          let lastX = 0;
          let lastY = 0;
          const onDown = (e: PointerEvent) => {
            dragging = true;
            lastX = e.clientX;
            lastY = e.clientY;
            pill.setPointerCapture(e.pointerId);
            e.preventDefault();
          };
          const onMove = (e: PointerEvent) => {
            if (!dragging) return;
            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;
            const rect = pill.getBoundingClientRect();
            const x = Math.max(0, Math.min(innerWidth - rect.width, rect.left + dx));
            const y = Math.max(0, Math.min(innerHeight - rect.height, rect.top + dy));
            pill.style.transform = `translate(${x - rect.left}px, ${y - rect.top}px)`;
          };
          const onUp = (e: PointerEvent) => {
            dragging = false;
            try {
              pill.releasePointerCapture(e.pointerId);
            } catch {}
          };
          pill.addEventListener('pointerdown', onDown);
          pill.addEventListener('pointermove', onMove);
          pill.addEventListener('pointerup', onUp);
          pill.addEventListener('pointercancel', onUp);
          return () => {
            pill.removeEventListener('pointerdown', onDown);
            pill.removeEventListener('pointermove', onMove);
            pill.removeEventListener('pointerup', onUp);
            pill.removeEventListener('pointercancel', onUp);
          };
        })();
      } catch {}
    },
    { id: BREAKPOINT_ID, label: message ? `⏸ ${message}` : 'Breakpoint' },
  );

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

  // The evaluate promise never resolves if the user never clicks (that IS the
  // pause) — the await above is the pause. Remove any leftovers defensively
  // (e.g. a second breakpoint racing a stuck one).
  await page.evaluate((id: string) => document.getElementById(id)?.remove(), BREAKPOINT_ID);
}

/** Remove the pill if a run is torn down mid-pause. */
export async function hideBreakpointOverlay(page: Page): Promise<void> {
  await page.evaluate((id: string) => document.getElementById(id)?.remove(), BREAKPOINT_ID);
}
