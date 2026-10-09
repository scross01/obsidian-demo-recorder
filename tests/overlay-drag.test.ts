// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { makeBreakpointDraggable } from '../src/overlay-drag.js';

/**
 * The drag math lives in a `page.evaluate` body — per testing conventions we
 * execute the captured callback against a DOM stub instead of mocking around
 * it. The transform must ACCUMULATE across move events: the original
 * implementation recomputed it from the current rect every move, which reset
 * it to the last single-event delta and snapped the pill back to its fixed
 * anchor ("repositioning doesn't work", 2026-10-08).
 */

function pointerEvent(type: string, x: number, y: number): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, { clientX: x, clientY: y, pointerId: 1 });
  return ev;
}

async function bindPill(rect = { left: 800, top: 14, width: 120, height: 40 }) {
  let body: (() => Promise<void>) | undefined;
  const page = {
    evaluate: vi.fn(async (fn: () => Promise<void>) => {
      body = fn;
    }),
  };
  await makeBreakpointDraggable(page as never);
  expect(page.evaluate).toHaveBeenCalledTimes(1);

  document.body.innerHTML = '<div id="odr-breakpoint">pill <button id="b">Continue</button></div>';
  const pill = document.getElementById('odr-breakpoint')!;
  pill.getBoundingClientRect = () =>
    ({
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  pill.setPointerCapture = vi.fn();
  pill.releasePointerCapture = vi.fn();

  await body!();
  return pill;
}

describe('breakpoint pill drag (overlay-drag)', () => {
  it('accumulates deltas across move events instead of resetting the transform', async () => {
    const pill = await bindPill();
    pill.dispatchEvent(pointerEvent('pointerdown', 900, 30));
    pill.dispatchEvent(pointerEvent('pointermove', 930, 50));
    pill.dispatchEvent(pointerEvent('pointermove', 960, 70));
    // +30,+20 then +30,+20 → total (60, 40) from the base box.
    expect(pill.style.transform).toBe('translate(60px, 40px)');
    pill.dispatchEvent(pointerEvent('pointerup', 960, 70));
    // The position must survive release (it did not, with the old math).
    expect(pill.style.transform).toBe('translate(60px, 40px)');
  });

  it('clamps the translated box inside the viewport', async () => {
    const pill = await bindPill();
    pill.dispatchEvent(pointerEvent('pointerdown', 900, 30));
    pill.dispatchEvent(pointerEvent('pointermove', 1500, 2000));
    // jsdom viewport is 1024×768; base 800/14 + 120×40 → max t = (104, 714).
    expect(pill.style.transform).toBe('translate(104px, 714px)');

    pill.dispatchEvent(pointerEvent('pointerup', 1500, 2000));
    // From tx=104 drag left past the min clamp (-base.left = -800).
    pill.dispatchEvent(pointerEvent('pointerdown', 500, 100));
    pill.dispatchEvent(pointerEvent('pointermove', -450, 100));
    expect(pill.style.transform).toBe('translate(-800px, 714px)');
  });

  it('ignores pointer moves before the press', async () => {
    const pill = await bindPill();
    pill.dispatchEvent(pointerEvent('pointermove', 950, 60));
    expect(pill.style.transform).toBe('');
  });

  // Plan 094: capture-on-press retargeted the trailing click to the pill
  // (Pointer Events spec), so the Continue button's listener never fired.
  // jsdom cannot simulate that retargeting — these tests pin the PREVENTION
  // (capture only after the threshold); the real-Chromium probe in the plan
  // pins the OUTCOME (the button's listener fires on a trusted click).
  it('does not capture the pointer on a plain press', async () => {
    const pill = await bindPill();
    pill.dispatchEvent(pointerEvent('pointerdown', 900, 30));
    pill.dispatchEvent(pointerEvent('pointerup', 900, 30));
    expect(pill.setPointerCapture).not.toHaveBeenCalled();
  });

  it('captures the pointer only once the drag crosses the threshold', async () => {
    const pill = await bindPill();
    pill.dispatchEvent(pointerEvent('pointerdown', 900, 30));
    // Sub-threshold: below 3px of travel — still a click, no capture, no move.
    pill.dispatchEvent(pointerEvent('pointermove', 901, 31));
    expect(pill.setPointerCapture).not.toHaveBeenCalled();
    expect(pill.style.transform).toBe('');
    // Crossing the threshold: capture fires once, and the accepted delta is
    // measured from the PRESS ORIGIN (sub-threshold moves never advance
    // lastX/lastY), so the transform is the full (30, 20), not (29, 19).
    pill.dispatchEvent(pointerEvent('pointermove', 930, 50));
    expect(pill.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(pill.setPointerCapture).toHaveBeenCalledWith(1);
    expect(pill.style.transform).toBe('translate(30px, 20px)');
  });

  it('swallows the click that follows a drag, but passes a plain click', async () => {
    const pill = await bindPill();
    const btn = document.getElementById('b')!;
    const btnClick = vi.fn();
    const docClick = vi.fn();
    btn.addEventListener('click', btnClick);
    document.addEventListener('click', docClick);

    // Drag ending on the button must not fire the resume handler.
    pill.dispatchEvent(pointerEvent('pointerdown', 900, 30));
    pill.dispatchEvent(pointerEvent('pointermove', 940, 30));
    pill.dispatchEvent(pointerEvent('pointerup', 940, 30));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(btnClick).not.toHaveBeenCalled();
    expect(docClick).not.toHaveBeenCalled();

    // A subsequent press with no movement is a plain click on Continue.
    pill.dispatchEvent(pointerEvent('pointerdown', 940, 30));
    pill.dispatchEvent(pointerEvent('pointerup', 940, 30));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(btnClick).toHaveBeenCalledTimes(1);
    expect(docClick).toHaveBeenCalledTimes(1);

    document.removeEventListener('click', docClick);
  });
});
