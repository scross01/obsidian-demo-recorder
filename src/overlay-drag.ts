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

    const start = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
      lastY = e.clientY;
      pill.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 0) moved = true;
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
      pill.releasePointerCapture(e.pointerId);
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
    pill.addEventListener('pointermove', move);
    pill.addEventListener('pointerup', up);
    pill.addEventListener('pointercancel', up);
    pill.addEventListener('click', swallowDragClick, true);
  });
}
