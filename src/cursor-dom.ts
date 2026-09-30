import { Page } from 'playwright';
import type { PathPoint } from './movement.js';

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
 * Play a precomputed natural path on the DOM cursor. The path is computed
 * once in Node (`movement.ts`) and shared with the real Playwright mouse,
 * so both always visit the identical points — easing is baked into the
 * point spacing; this side only maps time → index.
 */
export async function moveCursorNatural(
  page: Page,
  points: PathPoint[],
  durationMs?: number,
): Promise<void> {
  await page.evaluate(
    ({ pts, duration }) => {
      const el = document.getElementById('odr-cursor');
      if (!el) return;
      el.style.opacity = '1';
      // Disable CSS transition so requestAnimationFrame controls position
      el.style.transition = 'none';

      const cursor = el;
      const originalTransition = 'left 0.15s ease-out, top 0.15s ease-out, opacity 0.2s ease-in';
      const startTime = performance.now();
      const last = pts.length - 1;

      function frame(now: number) {
        const rawT = Math.min((now - startTime) / duration, 1);
        const idx = Math.min(Math.round(rawT * last), last);
        cursor.style.left = `${pts[idx].x}px`;
        cursor.style.top = `${pts[idx].y}px`;
        if (rawT < 1) {
          requestAnimationFrame(frame);
        } else {
          // Restore CSS transition for subsequent linear moves
          cursor.style.transition = originalTransition;
        }
      }

      requestAnimationFrame(frame);
    },
    { pts: points, duration: durationMs ?? 300 },
  );
  // Wait for the animation to complete plus a small buffer
  await page.waitForTimeout((durationMs ?? 300) + 16);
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
