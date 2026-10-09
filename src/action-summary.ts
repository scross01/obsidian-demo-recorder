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
  breakpoint: (action) => `breakpoint${action.message ? ` "${action.message}"` : ''}`,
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
  'toggle-plugin': (action) => `toggle-plugin ${action.plugin} → ${action.enabled ? 'on' : 'off'}`,
  'focus-sidebar': (action) => `focus-sidebar ${action.side ?? 'left'}`,
  'open-panel': (action) => `open-panel ${action.panel}`,
  'open-and-focus': (action) => `open-and-focus "${action.name}"`,
  'type-in-file': (action) => `type-in-file "${action.name}"`,
  'move-cursor-to': (action) =>
    `move-cursor-to ${action.selector ?? (action.x !== undefined && action.y !== undefined ? `(${action.x},${action.y})` : '?')}`,
};

/**
 * One short description per action type, for the inspector's action header
 * (plan 090). Imperative voice, ≤ 140 chars — phrasing cribbed from
 * docs/reference/actions.md's section intros. The `Record` over the union
 * makes an omission a typecheck error, same guard as ACTION_SUMMARY.
 */
export const ACTION_DESCRIPTIONS: Record<Action['type'], string> = {
  wait: 'Pause the demo for the given duration.',
  type: 'Type text into the focused editor (optionally clicking a target first).',
  press: 'Press a keyboard key or modifier combo, e.g. Escape or Control+Shift+P.',
  click: 'Move the DOM cursor to a target and left-click it.',
  'right-click': 'Move the DOM cursor to a target and right-click it (not captured on macOS).',
  dblclick: 'Double-click a target — rename in place, select words, enter edit mode.',
  hover: 'Glide the DOM cursor onto a target without clicking.',
  'mouse-move': 'Move the real mouse pointer to coordinates or a target (no DOM cursor glide).',
  'mouse-click': 'Click at raw viewport coordinates without resolving a target element.',
  fill: 'Clear an input and set its value in one step.',
  select: 'Choose an option in a native <select> dropdown.',
  drag: 'Drag from one target to another — reorder panes, move cards.',
  'wait-for': 'Block until a selector/text appears (or a predicate turns true), up to a timeout.',
  breakpoint:
    'Pause a preview run so you can inspect Obsidian, then click the on-screen Continue button to resume. Ignored when recording.',
  evaluate:
    'Run arbitrary JavaScript in the page — for anything the structured actions cannot express.',
  command: 'Execute an Obsidian command by ID, like opening the command palette and picking it.',
  'open-file': 'Open a vault file by basename in a new leaf.',
  'focus-editor': 'Focus the active markdown editor and place the caret at its start or end.',
  scroll: 'Scroll the page or a specific element up or down.',
  'scroll-to': 'Scroll until a target element is visible.',
  'overlay-show': 'Show a numbered step annotation over the UI — a badge the demo narrates with.',
  highlight: 'Draw a short-lived ring + wash around an element: “look here”.',
  'overlay-hide': 'Remove the step annotation overlay.',
  'cursor-hide': 'Hide the DOM cursor (e.g. for quiet passages).',
  'cursor-show': 'Show the DOM cursor again at its last position.',
  screenshot: 'Capture a named still from the viewport or a clipped element.',
  transition: 'Insert an editorial transition (fade/cut/dissolve) between passages.',
  'open-command-palette': 'Open Obsidian\u2019s command palette (Control/Cmd+P).',
  'open-switcher': 'Open the quick switcher (Control/Cmd+O).',
  'toggle-view': 'Toggle the active pane between source and reading (preview) mode.',
  theme: 'Flip the base theme light/dark and/or switch to an installed CSS theme.',
  'toggle-plugin': 'Enable or disable a staged community plugin mid-run.',
  'focus-sidebar': 'Move keyboard focus into the left or right sidebar.',
  'open-panel': 'Open a sidebar panel by view type (backlinks, outline, tags, ...).',
  'open-and-focus': 'Open a file and focus its editor — the composite of open-file + focus-editor.',
  'type-in-file': 'Open a file, focus its editor, and type text into it.',
  'move-cursor-to': 'Animate the DOM cursor to an element or coordinates without clicking.',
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
