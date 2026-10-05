/**
 * Which review surfaces are visible, and on which tab (plan 066).
 *
 * Plain TypeScript, no Vue, no DOM, for the reason `regions.ts` is: the rule is
 * the fix, so it has to be unit-testable under node vitest
 * (`tests/editor-review-view.test.ts`). The bug this module exists to prevent is
 * a mount condition, and mount conditions are exactly the thing that regresses
 * silently the next time someone adds a tab.
 */

export type Tab = 'timeline' | 'stills' | 'runs';

/** The player and its empty state belong to the Timeline tab alone. */
export function shouldShowPlayer(tab: Tab, reviewOn: boolean): boolean {
  return reviewOn && tab === 'timeline';
}

/** The board shows on Timeline — including for read-only (lossy) scripts. */
export function shouldShowBoard(tab: Tab): boolean {
  return tab === 'timeline';
}
