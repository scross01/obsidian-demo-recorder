import { Page } from 'playwright';

/**
 * Make the breakpoint pill draggable. Pointer capture keeps the drag alive
 * while the cursor leaves the pill, and the pill is clamped inside the
 * viewport.
 *
 * The transform is relative to the pill's UNTRANSFORMED position, so the
 * offset must ACCUMULATE (`tx += dx`): recomputing it from the current
 * bounding rect each move resets it to the last single-event delta and the
 * pill snaps back to its fixed anchor (bug, 2026-10-08 — "repositioning
 * doesn't work"). A click that follows a real drag is swallowed so releasing
 * on the Continue button after a drag doesn't resume the breakpoint.
 *
 * Pointer capture is DEFERRED to the first move past a small threshold
 * (plan 094): while a pointer is captured, the browser dispatches the
 * trailing `click` at the CAPTURE ELEMENT (the pill), so capturing on
 * pointerdown meant the Continue button's own click listener never fired —
 * the pause could not be resumed. A plain press never crosses the threshold,
 * never captures, and the click lands on the button where it belongs.
 */
export async function makeBreakpointDraggable(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pill = document.getElementById('odr-breakpoint');
    if (!pill) return;
    // Captured before the first drag — the base box never changes (fresh
    // pill per breakpoint), so it is a stable origin for the translate.
    const base = pill.getBoundingClientRect();
    let tx = 0;
    let ty = 0;
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const DRAG_THRESHOLD_PX = 3;
    const start = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      // lastX/lastY stay at the press origin through sub-threshold moves: the
      // first accepted move's delta includes them (a few px of jitter is lost
      // to the drag, imperceptibly), so the pill never jumps.
      lastX = e.clientX;
      lastY = e.clientY;
      // move/up live on DOCUMENT, not the pill: with capture deferred (plan
      // 094), a fast cursor outruns the pill and events past its edge target
      // other elements — the pill's own listener would never fire and the
      // drag would die on exit. The dragging guard makes them inert otherwise.
      // Re-adding the SAME function refs while active is a DOM no-op.
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', up);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      // Below the threshold this is still a click, not a drag: ignore it and
      // keep lastX/lastY at the press origin (plan 094).
      if (!moved && Math.abs(dx) + Math.abs(dy) <= DRAG_THRESHOLD_PX) return;
      if (!moved) {
        moved = true;
        pill.setPointerCapture(e.pointerId);
      }
      lastX = e.clientX;
      lastY = e.clientY;
      tx += dx;
      ty += dy;
      // Clamp: the translated box (base + t) must stay inside the viewport.
      tx = Math.max(-base.left, Math.min(innerWidth - base.width - base.left, tx));
      ty = Math.max(-base.top, Math.min(innerHeight - base.height - base.top, ty));
      pill.style.transform = `translate(${tx}px, ${ty}px)`;
    };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      // Capture is only taken once the drag crosses the threshold; releasing
      // an uncaptured pointer is a spec-level no-op but guarding keeps it
      // honest (and jsdom-silent).
      if (moved) pill.releasePointerCapture(e.pointerId);
    };
    // Capture phase on the pill runs before the Continue button's own click
    // handler (an ancestor's capture listeners fire before the target's): a
    // press-drag-release that ends on the button must not resume the pause.
    const swallowDragClick = (e: Event) => {
      if (!moved) return;
      moved = false;
      e.stopPropagation();
      e.preventDefault();
    };
    pill.addEventListener('pointerdown', start);
    pill.addEventListener('click', swallowDragClick, true);
  });
}
