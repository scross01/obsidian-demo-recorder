// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { PathPoint } from '../src/movement.js';

/**
 * Plan 021: execute moveCursorNatural's captured page.evaluate body under
 * jsdom (TEST-04 pattern) — the rAF transition lifecycle is browser behavior
 * no mock-assertion test can see: the CSS transition must be disabled while
 * requestAnimationFrame owns the cursor position and restored afterwards so
 * later linear moves keep their easing.
 */
describe('moveCursorNatural browser body (executed under jsdom)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function makePage() {
    return {
      evaluate: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
    };
  }

  function makeCursor(originalTransition: string): HTMLElement {
    const cursor = document.createElement('div');
    cursor.id = 'odr-cursor';
    cursor.style.transition = originalTransition;
    document.body.appendChild(cursor);
    return cursor;
  }

  it('disables style.transition at start and restores the original string at completion', async () => {
    const { moveCursorNatural } = await import('../src/cursor-dom.js');
    const page = makePage();
    const originalTransition = 'left 0.15s ease-out, top 0.15s ease-out, opacity 0.2s ease-in';
    const cursor = makeCursor(originalTransition);

    // Deterministic rAF + clock: frames only advance when we pump the queue.
    const rafQueue: Array<(now: number) => void> = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: (now: number) => void) => {
        rafQueue.push(cb);
        return rafQueue.length;
      }),
    );
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const pts: PathPoint[] = [
      { x: 0, y: 0 },
      { x: 50, y: 25 },
      { x: 100, y: 50 },
    ];
    await moveCursorNatural(page as never, pts, 300);

    // The evaluate body was captured, never executed by the mock — run it.
    const [fn, arg] = page.evaluate.mock.calls[0] as [
      (a: unknown) => unknown,
      { pts: PathPoint[]; duration: number },
    ];
    expect(arg).toEqual({ pts, duration: 300 });
    await fn(arg);

    // Start: transition off, cursor visible — rAF owns position from here.
    expect(cursor.style.opacity).toBe('1');
    expect(cursor.style.transition).toBe('none');

    // Mid-flight frame at t=1/3 → idx 1 of 3 points.
    now = 100;
    rafQueue.splice(0).forEach((cb) => cb(now));
    expect(cursor.style.left).toBe('50px');
    expect(cursor.style.top).toBe('25px');
    expect(cursor.style.transition).toBe('none'); // still owned by rAF mid-move
    expect(rafQueue).toHaveLength(1); // rawT < 1 → another frame scheduled

    // Completion frame at t=1 → final point, transition restored.
    now = 300;
    rafQueue.splice(0).forEach((cb) => cb(now));
    expect(cursor.style.left).toBe('100px');
    expect(cursor.style.top).toBe('50px');
    expect(cursor.style.transition).toBe(originalTransition);
    expect(rafQueue).toHaveLength(0); // rawT reached 1 → animation stopped

    // The Node side paces itself slightly past the duration (one-frame buffer).
    expect(page.waitForTimeout).toHaveBeenCalledWith(316);
  });
});
