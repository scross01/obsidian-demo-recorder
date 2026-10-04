import { Page } from 'playwright';

/** Default lifetime of a spotlight, in ms. Long enough to read, short enough not to linger. */
export const SPOTLIGHT_DEFAULT_DURATION_MS = 1200;

/**
 * Element spotlight: a ring plus a soft wash anchored to a target element —
 * the "look here" affordance (plan 054).
 *
 * WHY A RING AND NOT A SPOTLIGHT SCRIM
 *
 * The classic spotlight dims the whole viewport. That is the wrong choice here
 * for two reasons. A tutorial demo wants the viewer to keep reading the app
 * around the target — dimming everything else deletes the context that makes
 * the target meaningful. And DESIGN.md's density rule says the chrome
 * *whispers*; a full-viewport scrim is the loudest thing on screen. So the
 * target is lifted (ring + a low-alpha wash inside it) and nothing else is
 * touched.
 *
 * COLOUR (the plan asks a reviewer to scrutinise this over the animation code)
 *
 * - Ring: `var(--interactive-accent, #7c3aed)`. Variable-first per the Glass
 *   Rule; the literal is an obsidian.md-palette fallback per the Fallback Rule.
 *   A 2px ring is neither a background fill nor a large area, so it stays
 *   inside DESIGN.md's violet rule ("a voice, not a wall").
 * - Wash: the same accent at low alpha, confined to the target's own rect.
 * - Deliberately NOT the blue/green click pair — DESIGN.md reserves those hues
 *   for left/right click ripples, and reusing them would give one frame two
 *   meanings.
 *
 * LAYERING
 *
 * Sits at SPOTLIGHT_Z_INDEX: above every Obsidian surface (modals top out in
 * the hundreds) but BELOW the cursor, the click ripple and the keyboard
 * overlay, so chrome never dims chrome. The band above it — 2147483647 — is
 * reserved for those three and is not reused here.
 *
 * INVARIANT 2
 *
 * Everything this callback needs arrives in the argument object. No module-scope
 * reference (esbuild's `__name` wrapping makes those undefined in the browser),
 * and no `const`-assigned arrow helpers inside the body — those get wrapped
 * too and die as `__name is not defined` (measured, plan 053). Inner helpers
 * are `function` declarations, which survive.
 */
export const SPOTLIGHT_Z_INDEX = 2147483000;

export interface SpotlightSpec {
  /** Resolved target rect, in viewport pixels. */
  rect: { x: number; y: number; width: number; height: number };
  /** Optional selector to re-track while the spotlight is up (scrolling/typing). */
  selector?: string;
  /** Lifetime in ms; defaults to SPOTLIGHT_DEFAULT_DURATION_MS at the call site. */
  duration: number;
}

/**
 * Draw the spotlight. Non-blocking (like `overlay-show`): the animation runs in
 * the page and this resolves as soon as it is scheduled, so the next action is
 * not gated on the spotlight finishing.
 */
export async function showSpotlight(page: Page, spec: SpotlightSpec): Promise<void> {
  await page.evaluate(
    (arg: {
      rect: { x: number; y: number; width: number; height: number };
      selector: string | null;
      duration: number;
      zIndex: number;
      id: string;
    }) => {
      const SPOTLIGHT_ID = arg.id;

      // One spotlight at a time: re-using the id means a second highlight
      // replaces the first instead of stacking two rings on screen.
      const existing = document.getElementById(SPOTLIGHT_ID);
      if (existing) existing.remove();

      const box = document.createElement('div');
      box.id = SPOTLIGHT_ID;
      box.style.cssText = `
        position: fixed;
        z-index: ${arg.zIndex};
        pointer-events: none;
        box-sizing: border-box;
        border-radius: 8px;
        border: 2px solid var(--interactive-accent, #7c3aed);
        background: color-mix(in srgb, var(--interactive-accent, #7c3aed) 10%, transparent);
        box-shadow: 0 0 0 4px color-mix(in srgb, var(--interactive-accent, #7c3aed) 18%, transparent);
        transition: opacity 0.2s ease;
        opacity: 0;
      `;
      document.body.appendChild(box);

      let rect = arg.rect;
      let start = 0;
      // An explicit flag, not `if (!start)`: a first frame landing at exactly
      // now=0 would re-arm the start time on every frame and the spotlight
      // would never expire.
      let started = false;

      // First visible match, mirroring src/targeting.ts and the runner's
      // visibleFirst(): Obsidian keeps hidden duplicates mounted, so a plain
      // querySelector can return an invisible copy that would park the ring at
      // a stale rect.
      function findVisible(
        sel: string,
      ): { x: number; y: number; width: number; height: number } | null {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || cs.display === 'none') continue;
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }
        return null;
      }

      function place(): void {
        box.style.left = `${rect.x}px`;
        box.style.top = `${rect.y}px`;
        box.style.width = `${rect.width}px`;
        box.style.height = `${rect.height}px`;
      }

      function frame(now: number): void {
        if (!started) {
          start = now;
          started = true;
        }
        const elapsed = now - start;

        // Re-track so the ring stays on its target while the page scrolls or
        // the note reflows under typing.
        if (arg.selector) {
          const live = findVisible(arg.selector);
          if (live) rect = live;
        }
        place();

        if (elapsed < arg.duration) {
          requestAnimationFrame(frame);
        } else {
          box.style.opacity = '0';
          setTimeout(() => box.remove(), 200);
        }
      }

      place();
      requestAnimationFrame(() => {
        box.style.opacity = '1';
        requestAnimationFrame(frame);
      });
    },
    {
      rect: spec.rect,
      selector: spec.selector ?? null,
      duration: spec.duration,
      zIndex: SPOTLIGHT_Z_INDEX,
      id: 'odr-spotlight',
    },
  );
}
