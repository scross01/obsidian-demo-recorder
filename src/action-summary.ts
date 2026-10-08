import type { Action } from './types.js';

/**
 * One summary line per action type, for verbose CLI logging — and, since
 * plan 034, for the editor's timeline clip labels. The `Record` over
 * `Action['type']` makes the compiler enforce exhaustiveness: adding an
 * action to `types.ts` without a summary entry fails typecheck.
 *
 * This module must stay a leaf (zero runtime imports — type-only import
 * only): the editor client bundle imports it under Vite, and any runtime
 * dependency would drag server-side modules (Playwright et al.) into the
 * browser build.
 */
export const ACTION_SUMMARY: Record<Action['type'], (action: any) => string> = {
  wait: (action) => `wait ${action.ms}ms`,
  type: (action) =>
    `type "${action.text.length > 40 ? action.text.slice(0, 40) + '…' : action.text}"`,
  press: (action) => `press ${action.key}`,
  click: (action) => `click ${action.text ? `"${action.text}"` : action.selector}`,
  'right-click': (action) => `right-click ${action.text ? `"${action.text}"` : action.selector}`,
  dblclick: (action) => `dblclick ${action.text ? `"${action.text}"` : action.selector}`,
  hover: (action) => `hover ${action.text ? `"${action.text}"` : action.selector}`,
  'mouse-move': (action) => `mouse-move (${action.x}, ${action.y})`,
  'mouse-click': (action) => `mouse-click (${action.x}, ${action.y})`,
  fill: (action) => `fill ${action.selector}`,
  select: (action) => `select ${action.selector}`,
  drag: (action) => {
    const fromLabel =
      typeof action.from === 'string' ? action.from : `(${action.from.x},${action.from.y})`;
    const toLabel = typeof action.to === 'string' ? action.to : `(${action.to.x},${action.to.y})`;
    return `↔ drag ${fromLabel} → ${toLabel}`;
  },
  'wait-for': (action) => `wait-for ${action.selector ?? action.text ?? 'fn'}`,
  evaluate: (_action) => `evaluate`,
  command: (action) => `command ${action.id}`,
  'open-file': (action) => `open-file "${action.name}"`,
  'focus-editor': (action) => `focus-editor${action.position ? ` → ${action.position}` : ''}`,
  scroll: (action) => `scroll ${action.selector} ${action.direction}`,
  'scroll-to': (action) => `scroll-to ${action.selector}`,
  'overlay-show': (action) =>
    `overlay-show${typeof action.step === 'number' ? ` ${action.step}${typeof action.total === 'number' ? ` / ${action.total}` : ''}` : ''}`,
  highlight: (action) => `highlight ${action.text ? `"${action.text}"` : (action.selector ?? '?')}`,
  'overlay-hide': (_action) => `overlay-hide`,
  'cursor-hide': (_action) => `cursor-hide`,
  'cursor-show': (_action) => `cursor-show`,
  screenshot: (action) => `screenshot ${action.id ?? action.name}`,
  transition: (action) => `transition ${action.style}`,
  'open-command-palette': (_action) => `open-command-palette`,
  'open-switcher': (_action) => `open-switcher`,
  'toggle-view': (action) => `toggle-view${action.mode ? ` → ${action.mode}` : ''}`,
  // plan 085: mode is optional when `theme` names an installed CSS theme.
  theme: (action) => (action.theme ? `theme → ${action.theme}` : `theme → ${action.mode}`),
  'focus-sidebar': (action) => `focus-sidebar ${action.side ?? 'left'}`,
  'open-panel': (action) => `open-panel ${action.panel}`,
  'open-and-focus': (action) => `open-and-focus "${action.name}"`,
  'type-in-file': (action) => `type-in-file "${action.name}"`,
  'move-cursor-to': (action) =>
    `move-cursor-to ${action.selector ?? (action.x !== undefined && action.y !== undefined ? `(${action.x},${action.y})` : '?')}`,
};

/**
 * Format a brief summary of an action for CLI output / clip labels. An
 * out-of-union type (typo'd script) degrades to `▸ type` — the runner's
 * dispatch switch remains the fail-fast enforcement point.
 */
export function formatActionSummary(action: Action): string {
  const summarize = ACTION_SUMMARY[action.type] as unknown as ((a: Action) => string) | undefined;
  return summarize?.(action) ?? `▸ ${(action as { type: string }).type}`;
}
