import { describe, it, expect } from 'vitest';
import { estimateActionMs, estimateSceneMs, estimateScriptMs } from '../src/action-duration.js';

/** Light coverage (plan 034 reviewer addition): estimates feed clip widths —
 * plausibility, not exactness, is the contract. */

describe('estimateActionMs', () => {
  it('wait = ms + action delay', () => {
    expect(estimateActionMs({ type: 'wait', ms: 900 })).toBe(1200);
    expect(estimateActionMs({ type: 'wait', ms: 900 }, { actionDelay: 100 })).toBe(1000);
  });

  it('type scales with text length and per-keystroke delay', () => {
    // 3 ms/char of CDP dispatch on top of the key delay — measured 2026-10-10
    // (60 chars @ 50 ms typed in 3465 ms against a 3300 ms estimate).
    expect(estimateActionMs({ type: 'type', text: 'abcd', delay: 50 })).toBe(4 * 50 + 4 * 3 + 300);
    expect(
      estimateActionMs({ type: 'type', text: 'abcd' }, { actionDelay: 0, typeDelay: 10 }),
    ).toBe(4 * 13);
  });

  it('open-and-focus / type-in-file include the focus-editor cost (measured)', () => {
    // example.demo.ts spans, 2026-10-10: open-and-focus measured 1231/1170 ms
    // against an 800 ms estimate; type-in-file (21 chars @ 500 ms) 11817 ms.
    // Missing waits here were why the board ran ~1 s short of the video.
    expect(estimateActionMs({ type: 'open-and-focus', name: 'a.md' })).toBe(500 + 300 + 100 + 300);
    expect(
      estimateActionMs({ type: 'type-in-file', name: 'a.md', text: 'x'.repeat(21), delay: 500 }),
    ).toBe(500 + 300 + 100 + 100 + 21 * (500 + 3) + 300);
    expect(estimateActionMs({ type: 'open-file', name: 'a.md' })).toBe(500 + 300);
  });

  it('press scales with repeat (measured ~4 ms per press)', () => {
    expect(estimateActionMs({ type: 'press', key: 'Escape', repeat: 3 })).toBe(3 * 10 + 300);
  });

  it('transition and overlay-show use their durations', () => {
    expect(estimateActionMs({ type: 'transition', style: 'fade', duration: 2 })).toBe(2300);
    expect(estimateActionMs({ type: 'overlay-show', text: 'hi', duration: 1500 })).toBe(1800);
  });

  it('short actions cost at least the action delay', () => {
    expect(estimateActionMs({ type: 'focus-editor' })).toBe(300);
    expect(estimateActionMs({ type: 'click', text: 'Save' })).toBeGreaterThan(300);
  });
});

describe('estimateSceneMs / estimateScriptMs', () => {
  it('scene = actions + duration + scene delay', () => {
    const scene = {
      id: 's',
      name: 'S',
      duration: 1,
      actions: [{ type: 'wait', ms: 200 } as const],
    };
    expect(estimateSceneMs(scene)).toBe(500 + 1000 + 1000);
  });

  it('script adds cards (empty scenes contribute no scene delay)', () => {
    const script = {
      id: 'd',
      title: 'D',
      format: 'mp4' as const,
      width: 1,
      height: 1,
      fps: 30,
      titleCard: { text: 't', duration: 2 },
      endCard: { text: 'e', duration: 1 },
      scenes: [],
    };
    expect(estimateScriptMs(script)).toBe(2000 + 1000);
  });
});
