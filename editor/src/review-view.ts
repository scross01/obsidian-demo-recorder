/**
 * Which review surfaces are visible, and on which tab (plan 066).
 *
 * Plain TypeScript, no Vue, no DOM, for the reason `regions.ts` is: the rule is
 * the fix, so it has to be unit-testable under node vitest
 * (`tests/editor-review-view.test.ts`). The bug this module exists to prevent is
 * a mount condition, and mount conditions are exactly the thing that regresses
 * silently the next time someone adds a tab.
 */

/** Renamed from `stills` in plan 074 — `#stills` deep links still resolve
 *  (the legacy alias lives in App.vue's hash parsing). `vault` joined in
 *  plan 075 as a main tab (before Timeline, which stays the default);
 *  plan 079 moved Output after Runs to match the work → run → view flow. */
export type Tab = 'vault' | 'timeline' | 'runs' | 'output' | 'source';

/** The player and its empty state belong to the Timeline tab alone. */
export function shouldShowPlayer(tab: Tab, reviewOn: boolean): boolean {
  return reviewOn && tab === 'timeline';
}

/** The board shows on Timeline — including for read-only (lossy) scripts. */
export function shouldShowBoard(tab: Tab): boolean {
  return tab === 'timeline';
}
