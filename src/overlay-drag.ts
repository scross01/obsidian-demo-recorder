import { Page } from 'playwright';

/**
 * Make the breakpoint pill draggable. The drag cancels on pointer-up outside
 * the pill (cursor leaves the button). A drag moves the pill to follow the
 * cursor, clamped inside the viewport.
 */
export async function makeBreakpointDraggable(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pill = document.getElementById('odr-breakpoint');
    if (!pill) return;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const start = (e: PointerEvent) => {
      dragging = true;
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
      const rect = pill.getBoundingClientRect();
      const x = Math.max(0, Math.min(innerWidth - rect.width, rect.left + dx));
      const y = Math.max(0, Math.min(innerHeight - rect.height, rect.top + dy));
      pill.style.transform = `translate(${x - rect.left}px, ${y - rect.top}px)`;
    };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      pill.releasePointerCapture(e.pointerId);
    };
    pill.addEventListener('pointerdown', start);
    pill.addEventListener('pointermove', move);
    pill.addEventListener('pointerup', up);
    pill.addEventListener('pointercancel', up);
  });
}
