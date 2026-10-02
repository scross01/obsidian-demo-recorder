import { Page } from 'playwright';

export async function showClickHighlight(
  page: Page,
  x: number,
  y: number,
  button: 'left' | 'right' = 'left',
): Promise<void> {
  await page.evaluate(
    ({ x, y, button, clickPrefix }) => {
      const color = button === 'right' ? 'rgba(68, 207, 110, 0.6)' : 'rgba(2, 122, 255, 0.6)';

      const ripple = document.createElement('div');
      ripple.style.cssText = `
        position: fixed;
        left: ${x}px; top: ${y}px;
        transform: translate(-50%, -50%);
        width: 40px; height: 40px;
        border-radius: 50%;
        border: 2px solid ${color};
        z-index: 2147483647;
        pointer-events: none;
        animation: ${clickPrefix}-ripple 0.4s ease-out forwards;
      `;
      document.body.appendChild(ripple);

      const dot = document.createElement('div');
      dot.style.cssText = `
        position: fixed;
        left: ${x}px; top: ${y}px;
        transform: translate(-50%, -50%);
        width: 8px; height: 8px;
        border-radius: 50%;
        background: ${color};
        z-index: 2147483647;
        pointer-events: none;
        animation: ${clickPrefix}-dot 0.35s ease-out forwards;
      `;
      document.body.appendChild(dot);

      setTimeout(() => {
        ripple.remove();
        dot.remove();
      }, 450);
    },
    { x, y, button, clickPrefix: 'odr-click' },
  );
  // Wait one frame so the browser paints the animation before we proceed
  await page.waitForTimeout(16);
}
