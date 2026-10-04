// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Page } from 'playwright';
import {
  showSpotlight,
  SPOTLIGHT_Z_INDEX,
  SPOTLIGHT_DEFAULT_DURATION_MS,
} from '../src/spotlight.js';

/**
 * Plan 054 — element spotlight.
 *
 * These execute the REAL captured `page.evaluate` callback against a jsdom DOM
 * (the convention from tests/chrome-security.test.ts), so the loop, the
 * visible-first re-track and the cleanup are the code under test rather than a
 * re-implementation of them.
 *
 * `requestAnimationFrame` is captured and driven by hand. Left alone, jsdom
 * schedules frames on a real timer and "the spotlight removes itself after
 * 1200ms" becomes either a flake or a 1.2s sleep.
 */
const realEvalPage = () =>
  ({
    evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => Promise.resolve(fn(arg)),
  }) as unknown as Page;

/** Run one showSpotlight and hand back the frames it scheduled. */
async function paint(
  rect = { x: 10, y: 20, width: 300, height: 40 },
  opts: { duration?: number; selector?: string } = {},
) {
  const frames: Array<(now: number) => void> = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => {
    frames.push(cb);
    return frames.length;
  });
  const page = realEvalPage();
  await showSpotlight(page, {
    rect,
    duration: opts.duration ?? SPOTLIGHT_DEFAULT_DURATION_MS,
    selector: opts.selector,
  });
  return frames;
}

const flat = (el: Element) => el.getAttribute('style')!.replace(/\s+/g, '');
const ring = () => document.getElementById('odr-spotlight');

/** Give an element a fixed rect; jsdom reports 0x0 for everything by default. */
function setRect(el: Element, rect: { x: number; y: number; width: number; height: number }): void {
  el.getBoundingClientRect = () =>
    ({
      x: rect.x,
      y: rect.y,
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
      right: rect.x + rect.width,
      bottom: rect.y + rect.height,
    }) as DOMRect;
}

describe('plan 054: element spotlight', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('injects one ring at the resolved rect and does not block', async () => {
    await paint({ x: 10, y: 20, width: 300, height: 40 });
    const el = ring();
    expect(el).not.toBeNull();
    expect(flat(el!)).toContain('left:10px');
    expect(flat(el!)).toContain('top:20px');
    expect(flat(el!)).toContain('width:300px');
    expect(flat(el!)).toContain('height:40px');
  });

  // The plan asks a reviewer to weigh DESIGN.md conformance above the animation
  // code, so the colour rule is pinned rather than eyeballed.
  it('colours are variable-first with obsidian.md fallbacks, and not the click hues', async () => {
    await paint();
    const style = flat(ring()!);
    expect(style).toContain('var(--interactive-accent,#7c3aed)');
    // The two-hue click palette (blue left / green right) is reserved.
    expect(style).not.toContain('rgba(2,122,255');
    expect(style).not.toContain('rgba(68,207,110');
    expect(style).not.toContain('#027aff');
    expect(style).not.toContain('#44cf6e');
  });

  it('layers above app content but below the cursor/overlay/ripple band', async () => {
    await paint();
    const style = flat(ring()!);
    expect(style).toContain(`z-index:${SPOTLIGHT_Z_INDEX}`);
    expect(SPOTLIGHT_Z_INDEX).toBeGreaterThan(999999); // cards + app surfaces
    expect(SPOTLIGHT_Z_INDEX).toBeLessThan(2147483647); // cursor/overlay/ripple band
  });

  it('is pointer-transparent so a click can still land on the highlighted target', async () => {
    await paint();
    expect(flat(ring()!)).toContain('pointer-events:none');
  });

  it('re-showing replaces the ring instead of stacking two', async () => {
    await paint();
    const first = ring();
    await paint({ x: 0, y: 0, width: 10, height: 10 });
    const second = ring();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(document.querySelectorAll('#odr-spotlight')).toHaveLength(1);
  });

  it('fades in on the first frame, then starts the animation loop', async () => {
    const frames = await paint();
    // One rAF up front (fade in), which then schedules the animation frame —
    // so the loop cannot start on the same tick the element is created.
    expect(frames).toHaveLength(1);
    frames[0](0);
    expect(flat(ring()!)).toContain('opacity:1');
    expect(frames).toHaveLength(2);
  });

  it('re-tracks a moving target on every frame while it is up', async () => {
    document.body.innerHTML = '<div id="t"></div>';
    const target = document.getElementById('t')!;
    setRect(target, { x: 100, y: 100, width: 50, height: 50 });
    const frames = await paint({ x: 0, y: 0, width: 1, height: 1 }, { selector: '#t' });

    frames[0](0);
    frames[1](16); // first animation frame: adopts the target's real rect
    expect(flat(ring()!)).toContain('left:100px');

    setRect(target, { x: 300, y: 100, width: 50, height: 50 });
    frames[2](32);
    expect(flat(ring()!)).toContain('left:300px');
  });

  it('ignores hidden duplicates when re-tracking, like clicks do (plan 052)', async () => {
    document.body.innerHTML = '<div id="a" hidden></div><div id="b"></div>';
    const [a, b] = [document.getElementById('a')!, document.getElementById('b')!];
    setRect(a, { x: 10, y: 10, width: 100, height: 100 });
    setRect(b, { x: 200, y: 200, width: 100, height: 100 });
    const frames = await paint({ x: 0, y: 0, width: 1, height: 1 }, { selector: 'div' });

    frames[0](0);
    frames[1](16);
    expect(flat(ring()!)).toContain('left:200px');
  });

  it('fades out and removes itself once the duration elapses', async () => {
    vi.useFakeTimers();
    const frames = await paint({ x: 0, y: 0, width: 10, height: 10 }, { duration: 1200 });
    frames[0](0);
    frames[1](0); // animation starts
    expect(ring()).not.toBeNull();

    frames[2](1199); // still inside the window: fully opaque, still present
    expect(flat(ring()!)).toContain('opacity:1');
    expect(ring()).not.toBeNull();

    frames[3](1200); // elapsed == duration -> fade out
    expect(flat(ring()!)).toContain('opacity:0');

    await vi.advanceTimersByTimeAsync(250); // the removal timer
    expect(ring()).toBeNull();
  });
});
