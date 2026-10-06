import { describe, it, expect } from 'vitest';
import { shouldShowBoard, shouldShowPlayer, type Tab } from '../editor/src/review-view.js';

/**
 * Review-visibility predicates (plan 066): the player and its empty state must
 * render on the Timeline tab ONLY — never over Output or Runs — and the board
 * must render on Timeline for both editable and read-only (lossy) scripts.
 * These two functions are the single home of that rule; App.vue consumes it.
 * (Plan 074 renamed the `stills` tab to `output`; the rules did not change.)
 */

const tabs: Tab[] = ['vault', 'timeline', 'output', 'runs'];

describe('shouldShowPlayer (plan 066)', () => {
  it('is false on the Output tab even with Review on', () => {
    expect(shouldShowPlayer('output', true)).toBe(false);
  });

  it('is false on the Vault tab even with Review on (plan 075)', () => {
    expect(shouldShowPlayer('vault', true)).toBe(false);
  });

  it('is false on the Runs tab even with Review on', () => {
    expect(shouldShowPlayer('runs', true)).toBe(false);
  });

  it('is true only on the Timeline tab with Review on', () => {
    expect(shouldShowPlayer('timeline', true)).toBe(true);
  });

  it('is false on the Timeline tab when Review is off', () => {
    expect(shouldShowPlayer('timeline', false)).toBe(false);
  });

  it('is false on every tab when Review is off', () => {
    for (const t of tabs) expect(shouldShowPlayer(t, false)).toBe(false);
  });
});

describe('shouldShowBoard (plan 066)', () => {
  it('is true on the Timeline tab', () => {
    expect(shouldShowBoard('timeline')).toBe(true);
  });

  it('is false on the Output tab', () => {
    expect(shouldShowBoard('output')).toBe(false);
  });

  it('is false on the Vault tab (plan 075)', () => {
    expect(shouldShowBoard('vault')).toBe(false);
  });

  it('is false on the Runs tab', () => {
    expect(shouldShowBoard('runs')).toBe(false);
  });
});
