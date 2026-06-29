import { Page } from 'playwright';

const CURSOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="28" viewBox="0 0 24 28">
  <path d="M1 1 L1 21 L6 16 L11 25 L14 23.5 L9 14.5 L16 14 Z"
        fill="white" stroke="#222" stroke-width="1.5" stroke-linejoin="round"/>
</svg>`;

export async function injectCursor(page: Page): Promise<void> {
  await page.evaluate(
    ({ svg, cursorId }) => {
      if (document.getElementById(cursorId)) return;

      const cursor = document.createElement('div');
      cursor.id = cursorId;
      cursor.style.cssText = `
        position: fixed;
        top: 0; left: 0;
        width: 24px; height: 28px;
        z-index: 2147483647;
        pointer-events: none;
        opacity: 0;
        transition: left 0.15s ease-out, top 0.15s ease-out, opacity 0.2s ease-in;
        will-change: left, top;
      `;
      cursor.innerHTML = svg;
      document.body.appendChild(cursor);

      const style = document.createElement('style');
      style.textContent = `
        @keyframes odr-click-ripple {
          0%   { transform: translate(-50%, -50%) scale(0);   opacity: 0.7; }
          100% { transform: translate(-50%, -50%) scale(1);   opacity: 0;   }
        }
        @keyframes odr-click-dot {
          0%   { transform: translate(-50%, -50%) scale(1);  opacity: 0.9; }
          100% { transform: translate(-50%, -50%) scale(0.6); opacity: 0;  }
        }
      `;
      document.head.appendChild(style);
    },
    { svg: CURSOR_SVG, cursorId: 'odr-cursor' },
  );
}

export async function moveCursor(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ({ x, y }) => {
      const el = document.getElementById('odr-cursor');
      if (!el) return;
      el.style.opacity = '1';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    },
    { x, y },
  );
}

/**
 * Move the visual cursor along a natural, human-like path using a quadratic
 * bezier curve with ease-in-out timing. The cursor accelerates at the start
 * and decelerates at the end, with a slight perpendicular arc.
 */
export async function moveCursorNatural(
  page: Page,
  x: number,
  y: number,
  durationMs?: number,
): Promise<void> {
  await page.evaluate(
    ({ x, y, duration }) => {
      const el = document.getElementById('odr-cursor');
      if (!el) return;
      el.style.opacity = '1';
      // Disable CSS transition so requestAnimationFrame controls position
      el.style.transition = 'none';

      // Read current position from the element (or default to 0,0)
      const fromX = parseFloat(el.style.left) || 0;
      const fromY = parseFloat(el.style.top) || 0;

      // Quadratic bezier control point: perpendicular offset for natural arc
      const dx = x - fromX;
      const dy = y - fromY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Arc magnitude scales with distance but is capped
      const arc = Math.min(dist * 0.15, 40);
      // Perpendicular direction (rotate 90 degrees)
      const midX = (fromX + x) / 2 + (-dy / (dist || 1)) * arc;
      const midY = (fromY + y) / 2 + (dx / (dist || 1)) * arc;

      const startTime = performance.now();
      const originalTransition = 'left 0.15s ease-out, top 0.15s ease-out, opacity 0.2s ease-in';

      // Ease-in-out cubic timing
      function easeInOutCubic(t: number): number {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      }

      function quadraticBezier(t: number): [number, number] {
        const u = 1 - t;
        const px = u * u * fromX + 2 * u * t * midX + t * t * x;
        const py = u * u * fromY + 2 * u * t * midY + t * t * y;
        return [px, py];
      }

      // el is guaranteed non-null by the guard above; capture for TS narrowing
      const cursor = el;

      function frame(now: number) {
        const elapsed = now - startTime;
        const rawT = Math.min(elapsed / duration, 1);
        const t = easeInOutCubic(rawT);
        const [rawPx, rawPy] = quadraticBezier(t);
        const px = Math.round(rawPx);
        const py = Math.round(rawPy);
        cursor.style.left = `${px}px`;
        cursor.style.top = `${py}px`;
        if (rawT < 1) {
          requestAnimationFrame(frame);
        } else {
          // Restore CSS transition for subsequent linear moves
          cursor.style.transition = originalTransition;
        }
      }

      requestAnimationFrame(frame);
    },
    { x, y, duration: durationMs ?? 300 },
  );
  // Wait for the animation to complete plus a small buffer
  await page.waitForTimeout((durationMs ?? 300) + 16);
}

/**
 * Resolve the target position of a move-cursor-to action without moving.
 * Returns the final {x,y} the cursor will land on.
 */
export async function resolveCursorTarget(
  page: Page,
  selector: string,
  offset?: { x: number; y: number },
): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ selector, offset }) => {
      const target = document.querySelector(selector);
      if (!target || !(target instanceof HTMLElement)) return null;
      const rect = target.getBoundingClientRect();
      const x = offset ? rect.left + offset.x : rect.left + rect.width / 2;
      const y = offset ? rect.top + offset.y : rect.top + rect.height / 2;
      return { x, y };
    },
    { selector, offset },
  );
}

export async function moveCursorToElement(
  page: Page,
  selector: string,
  offset?: { x: number; y: number },
): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ selector, offset }) => {
      const target = document.querySelector(selector);
      if (!target || !(target instanceof HTMLElement)) return null;
      const rect = target.getBoundingClientRect();
      const x = offset
        ? rect.left + offset.x
        : rect.left + rect.width / 2;
      const y = offset
        ? rect.top + offset.y
        : rect.top + rect.height / 2;

      const cursor = document.getElementById('odr-cursor');
      if (cursor) {
        cursor.style.opacity = '1';
        cursor.style.left = `${x}px`;
        cursor.style.top = `${y}px`;
      }
      return { x, y };
    },
    { selector, offset },
  );
}

export async function showClickHighlight(
  page: Page,
  x: number,
  y: number,
  button: 'left' | 'right' = 'left',
): Promise<void> {
  await page.evaluate(
    ({ x, y, button, clickPrefix }) => {
      const color =
        button === 'right'
          ? 'rgba(74, 222, 128, 0.6)'
          : 'rgba(96, 165, 250, 0.6)';

      const ripple = document.createElement('div');
      ripple.style.cssText = `
        position: fixed;
        left: ${x}px; top: ${y}px;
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

export async function hideCursor(page: Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.getElementById('odr-cursor');
    if (el) el.style.opacity = '0';
  });
}

export async function showCursor(page: Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.getElementById('odr-cursor');
    if (el) el.style.opacity = '1';
  });
}

export async function removeCursor(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.getElementById('odr-cursor')?.remove();
    document.querySelectorAll('[style*="odr-click"]').forEach((el) => el.remove());
  });
}
