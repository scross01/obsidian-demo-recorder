import type { Action, VideoScript } from './types.js';

/**
 * Editor schema (plan 035, Design decision 1): a hand-written, compiler-
 * enforced FieldSpec table driving the visual editor's inspector forms. The
 * `Record<Action['type'], FieldSpec[]>` makes adding an action to
 * `types.ts` without a form a typecheck error, and every select field's
 * `options` list is pinned to the corresponding TS union via `ExactOptions`
 * (a mismatch fails to compile). The runtime tests re-assert both invariants
 * (tests/editor-schema.test.ts).
 *
 * This module must stay a leaf (type-only imports only): the editor client
 * bundle imports it under Vite, and any runtime dependency would drag
 * server-side modules into the browser build (same discipline as
 * src/action-summary.ts).
 */

export type FieldKind =
  | 'string' // single-line text input
  | 'text' // multi-line textarea
  | 'number'
  | 'boolean'
  | 'select' // dropdown; `options` mirrors the TS union's members
  | 'selector' // selector-flavored string field (obsidian selector highlighting)
  | 'raw'; // JSON textarea for nested objects (drag.from/to, offset) — parsed on save

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  /** kind === 'select' — the TS union's members, in declaration order. */
  options?: readonly string[];
  /** Absent means required: the field must be present (validation). */
  optional?: boolean;
  /** Rendered by a dedicated surface; not part of the generic form (plan 078). */
  hidden?: boolean;
  /** Plan 087: the field's suggestions come from live editor state, not a
   *  static list — 'configuredThemes' renders a dropdown of
   *  `store.configuredThemeNames()` with a manual-typing fallback (themes can
   *  also be installed outside setup, so validation stays a plain string).
   *  Plan 096: 'configuredPlugins' renders `store.configuredPluginNames()` —
   *  the `setup.plugins` entries (strings and object ids), same fallback. */
  dynamicOptions?: 'configuredThemes' | 'configuredPlugins';
  /** Plan 089: static suggestions rendered as a datalist on the text input —
   *  guidance, not validation (unlike `select`'s `options`). */
  suggestedOptions?: readonly string[];
  help?: string;
}

/**
 * Compile-time assertion: OPTIONS lists exactly the members of UNION —
 * none missing, none extra. A mismatch collapses the type to `never` and
 * the `as ExactOptions<...>` cast fails to compile.
 */
type ExactOptions<OPTIONS extends readonly string[], UNION extends string> = [
  Exclude<UNION, OPTIONS[number]>,
] extends [never]
  ? [Exclude<OPTIONS[number], UNION>] extends [never]
    ? OPTIONS
    : never
  : never;

/** Build a select options list pinned to the TS union it mirrors. */
function options<OPTIONS extends readonly string[], UNION extends string>(
  opts: ExactOptions<OPTIONS, UNION>,
): readonly string[] {
  return opts;
}

type TransitionAction = Extract<Action, { type: 'transition' }>;
type MouseButton = NonNullable<Extract<Action, { type: 'mouse-click' }>['button']>;
type MovementKind = NonNullable<Extract<Action, { type: 'mouse-move' }>['movement']>;
type ScrollDirection = NonNullable<Extract<Action, { type: 'scroll' }>['direction']>;
type ScreenshotFormat = NonNullable<Extract<Action, { type: 'screenshot' }>['format']>;
type ToggleViewMode = NonNullable<Extract<Action, { type: 'toggle-view' }>['mode']>;
type SidebarSide = NonNullable<Extract<Action, { type: 'focus-sidebar' }>['side']>;
type CaretPosition = NonNullable<Extract<Action, { type: 'focus-editor' }>['position']>;
type ThemeMode = NonNullable<Extract<Action, { type: 'theme' }>['mode']>; // plan 085: mode is optional when `theme` is set
type ScriptFormat = VideoScript['format'];

/** Select/enum fields of actions, keyed `type.key` — pinned to the TS unions. */
export const ACTION_ENUM_OPTIONS = {
  'mouse-click.button': options<['left', 'right'], MouseButton>(['left', 'right']),
  'mouse-click.movement': options<['linear', 'natural'], MovementKind>(['linear', 'natural']),
  'mouse-move.movement': options<['linear', 'natural'], MovementKind>(['linear', 'natural']),
  'move-cursor-to.movement': options<['linear', 'natural'], MovementKind>(['linear', 'natural']),
  'scroll.direction': options<['up', 'down'], ScrollDirection>(['up', 'down']),
  'screenshot.format': options<['png', 'webp', 'jpeg'], ScreenshotFormat>(['png', 'webp', 'jpeg']),
  'transition.style': options<['fade', 'cut', 'dissolve'], TransitionAction['style']>([
    'fade',
    'cut',
    'dissolve',
  ]),
  'toggle-view.mode': options<['source', 'preview'], ToggleViewMode>(['source', 'preview']),
  'theme.mode': options<['light', 'dark'], ThemeMode>(['light', 'dark']),
  'focus-editor.position': options<['start', 'end'], CaretPosition>(['start', 'end']),
  'focus-sidebar.side': options<['left', 'right'], SidebarSide>(['left', 'right']),
  'script.format': options<['gif', 'mp4'], ScriptFormat>(['gif', 'mp4']),
  'stills.mode': options<['only', 'with-video'], 'only' | 'with-video'>(['only', 'with-video']),
} as const;

const MOUSE_TARGET_FIELDS: FieldSpec[] = [
  { key: 'selector', label: 'Selector', kind: 'selector', optional: true },
  { key: 'text', label: 'Text', kind: 'string', optional: true },
  {
    key: 'scope',
    label: 'Scope',
    kind: 'selector',
    optional: true,
    help: 'ancestor scope for text',
  },
];

const CLICK_FIELDS: FieldSpec[] = [
  ...MOUSE_TARGET_FIELDS,
  { key: 'description', label: 'Description', kind: 'string', optional: true },
  {
    key: 'offset',
    label: 'Offset (px)',
    kind: 'raw',
    optional: true,
    help: 'JSON { x, y } offset from the target',
  },
];

/**
 * Plan 089: common Playwright key names for the press action's suggestions
 * (datalist — free typing stays valid; combos like Control+Shift+P are typed).
 */
export const PRESS_KEY_SUGGESTIONS: readonly string[] = [
  'Enter',
  'Tab',
  'Escape',
  'Backspace',
  'Delete',
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
];

/**
 * Plan 089: Obsidian's core panel names for open-panel's suggestions
 * (examples, not an enum — plugins register additional view types).
 */
export const PANEL_NAME_SUGGESTIONS: readonly string[] = [
  'backlinks',
  'outline',
  'tags',
  'bookmarks',
  'graph',
  'search',
];

/**
 * One FieldSpec list per action type, fields in the action's `types.ts`
 * declaration order. Exhaustive by construction: the `Record` over
 * `Action['type']` fails typecheck when a union member is missing.
 */
export const ACTION_FIELDS: Record<Action['type'], FieldSpec[]> = {
  wait: [{ key: 'ms', label: 'Duration (ms)', kind: 'number' }],
  type: [
    { key: 'text', label: 'Text', kind: 'text' },
    { key: 'selector', label: 'Selector', kind: 'selector', optional: true },
    { key: 'delay', label: 'Per-keystroke delay (ms)', kind: 'number', optional: true },
  ],
  press: [
    {
      key: 'key',
      label: 'Key',
      kind: 'string',
      suggestedOptions: PRESS_KEY_SUGGESTIONS,
      help: 'Playwright key name — pick a common one or type any (combos: Control+Shift+P)',
    },
    { key: 'repeat', label: 'Repeat', kind: 'number', optional: true },
  ],
  click: CLICK_FIELDS,
  'right-click': CLICK_FIELDS,
  dblclick: CLICK_FIELDS,
  hover: MOUSE_TARGET_FIELDS,
  'mouse-move': [
    { key: 'x', label: 'X (px)', kind: 'number', optional: true },
    { key: 'y', label: 'Y (px)', kind: 'number', optional: true },
    ...MOUSE_TARGET_FIELDS,
    {
      key: 'offset',
      label: 'Offset (px)',
      kind: 'raw',
      optional: true,
      help: 'JSON { x, y } offset from the target',
    },
    { key: 'steps', label: 'Steps', kind: 'number', optional: true },
    {
      key: 'movement',
      label: 'Movement',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['mouse-move.movement'],
      optional: true,
    },
    { key: 'duration', label: 'Duration (ms)', kind: 'number', optional: true },
  ],
  'mouse-click': [
    { key: 'x', label: 'X (px)', kind: 'number' },
    { key: 'y', label: 'Y (px)', kind: 'number' },
    {
      key: 'button',
      label: 'Button',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['mouse-click.button'],
      optional: true,
    },
    {
      key: 'movement',
      label: 'Movement',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['mouse-click.movement'],
      optional: true,
    },
    { key: 'duration', label: 'Duration (ms)', kind: 'number', optional: true },
  ],
  fill: [
    { key: 'selector', label: 'Selector', kind: 'selector' },
    { key: 'text', label: 'Text', kind: 'text' },
  ],
  select: [
    { key: 'selector', label: 'Selector', kind: 'selector' },
    { key: 'value', label: 'Value', kind: 'string' },
  ],
  drag: [
    {
      key: 'from',
      label: 'From',
      kind: 'raw',
      help: 'selector string or JSON { x, y }',
    },
    {
      key: 'to',
      label: 'To',
      kind: 'raw',
      help: 'selector string or JSON { x, y }',
    },
    { key: 'steps', label: 'Steps', kind: 'number', optional: true },
  ],
  'wait-for': [
    // NOTE: wait-for has no `scope` in types.ts — MOUSE_TARGET_FIELDS is not reused.
    { key: 'selector', label: 'Selector', kind: 'selector', optional: true },
    { key: 'text', label: 'Text', kind: 'string', optional: true },
    { key: 'fn', label: 'Predicate fn', kind: 'text', optional: true },
    { key: 'timeout', label: 'Timeout (ms)', kind: 'number', optional: true },
  ],
  evaluate: [
    { key: 'fn', label: 'Function body', kind: 'text' },
    { key: 'description', label: 'Description', kind: 'string', optional: true },
  ],
  command: [
    { key: 'id', label: 'Command id', kind: 'string' },
    { key: 'description', label: 'Description', kind: 'string', optional: true },
  ],
  'open-file': [{ key: 'name', label: 'File name', kind: 'string' }],
  'focus-editor': [
    {
      key: 'position',
      label: 'Caret position',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['focus-editor.position'],
      optional: true,
      help: 'Where the caret lands before typing. Omit to keep Obsidian’s default placement.',
    },
  ],
  scroll: [
    { key: 'selector', label: 'Selector', kind: 'selector' },
    {
      key: 'direction',
      label: 'Direction',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['scroll.direction'],
    },
    { key: 'amount', label: 'Amount', kind: 'number', optional: true },
  ],
  'scroll-to': [{ key: 'selector', label: 'Selector', kind: 'selector' }],
  'overlay-show': [
    { key: 'text', label: 'Text', kind: 'text' },
    { key: 'duration', label: 'Duration (ms)', kind: 'number', optional: true },
    {
      key: 'step',
      label: 'Step',
      kind: 'number',
      optional: true,
      help: '1-based step number, shown as a leading chip (e.g. “3 / 7”).',
    },
    {
      key: 'total',
      label: 'Total steps',
      kind: 'number',
      optional: true,
      help: 'Denominator for the step chip. Omit to show the number alone.',
    },
    {
      key: 'style',
      label: 'Style override',
      kind: 'raw',
      optional: true,
      help: 'JSON { fontSize, color, background } — e.g. { "fontSize": 28 }. Omit for the theme default.',
    },
  ],
  highlight: [
    ...MOUSE_TARGET_FIELDS,
    {
      key: 'duration',
      label: 'Duration (ms)',
      kind: 'number',
      optional: true,
      help: 'How long the ring stays up (default 1200).',
    },
  ],
  'overlay-hide': [],
  'cursor-hide': [],
  'cursor-show': [],
  screenshot: [
    { key: 'name', label: 'Name', kind: 'string' },
    {
      key: 'id',
      label: 'Stable id',
      kind: 'string',
      optional: true,
      help: 'lowercase kebab-case, unique across the script',
    },
    ...MOUSE_TARGET_FIELDS,
    {
      key: 'padding',
      label: 'Clip padding',
      kind: 'raw',
      optional: true,
      help: 'number or JSON { top, bottom, left, right }',
    },
    {
      key: 'format',
      label: 'Format',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['screenshot.format'],
      optional: true,
    },
    { key: 'quality', label: 'Quality (1-100)', kind: 'number', optional: true },
  ],
  transition: [
    {
      key: 'style',
      label: 'Style',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['transition.style'],
    },
    { key: 'duration', label: 'Duration (s)', kind: 'number', optional: true },
  ],
  'open-command-palette': [],
  'open-switcher': [],
  'toggle-view': [
    {
      key: 'mode',
      label: 'Mode',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['toggle-view.mode'],
      optional: true,
    },
  ],
  theme: [
    {
      key: 'mode',
      label: 'Base mode',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['theme.mode'],
      optional: true,
      help: 'Flip Obsidian’s base theme mid-run (light/dark). Optional when a CSS theme name is set.',
    },
    {
      key: 'theme',
      label: 'CSS theme',
      kind: 'string',
      optional: true,
      dynamicOptions: 'configuredThemes',
      help: 'Installed theme name (setup.themes installs one). Switches via app.customCss.setTheme.',
    },
  ],
  'toggle-plugin': [
    {
      key: 'plugin',
      label: 'Plugin',
      kind: 'string',
      dynamicOptions: 'configuredPlugins',
      help: 'Staged community plugin (setup.plugins) — id or name. Enable loads it; disable unloads it.',
    },
    { key: 'enabled', label: 'Enabled', kind: 'boolean' },
  ],
  'focus-sidebar': [
    {
      key: 'side',
      label: 'Side',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['focus-sidebar.side'],
      optional: true,
    },
  ],
  'open-panel': [
    {
      key: 'panel',
      label: 'Panel',
      kind: 'string',
      suggestedOptions: PANEL_NAME_SUGGESTIONS,
      help: 'Core panels: backlinks, outline, tags, bookmarks, graph, search — or any view type a plugin registers',
    },
  ],
  breakpoint: [
    {
      key: 'message',
      label: 'Note',
      kind: 'string',
      optional: true,
      help: 'Printed when the pause hits (preview only; ignored when recording)',
    },
  ],
  'open-and-focus': [{ key: 'name', label: 'File name', kind: 'string' }],
  'type-in-file': [
    { key: 'name', label: 'File name', kind: 'string' },
    { key: 'text', label: 'Text', kind: 'text' },
    { key: 'delay', label: 'Per-keystroke delay (ms)', kind: 'number', optional: true },
  ],
  'move-cursor-to': [
    ...MOUSE_TARGET_FIELDS,
    { key: 'x', label: 'X (px)', kind: 'number', optional: true },
    { key: 'y', label: 'Y (px)', kind: 'number', optional: true },
    {
      key: 'offset',
      label: 'Offset (px)',
      kind: 'raw',
      optional: true,
      help: 'JSON { x, y } offset from the target',
    },
    {
      key: 'movement',
      label: 'Movement',
      kind: 'select',
      options: ACTION_ENUM_OPTIONS['move-cursor-to.movement'],
      optional: true,
    },
    { key: 'duration', label: 'Duration (ms)', kind: 'number', optional: true },
  ],
};

/** Scene inspector fields (decision 6). */
export const SCENE_FIELDS: FieldSpec[] = [
  { key: 'id', label: 'Id', kind: 'string' },
  { key: 'name', label: 'Name', kind: 'string' },
  { key: 'duration', label: 'Hold (s)', kind: 'number', optional: true },
  { key: 'narration', label: 'Narration', kind: 'text', optional: true },
  { key: 'backgroundColor', label: 'Background color', kind: 'string', optional: true },
];

/** Card inspector fields (title/end card), dotted `titleCard.*` / `endCard.*`. */
export const CARD_FIELDS: FieldSpec[] = [
  { key: 'text', label: 'Text', kind: 'string' },
  { key: 'subtitle', label: 'Subtitle', kind: 'string', optional: true },
  { key: 'duration', label: 'Duration (s)', kind: 'number', optional: true },
  { key: 'background', label: 'Background', kind: 'string', optional: true },
  { key: 'color', label: 'Color', kind: 'string', optional: true },
  { key: 'accentColor', label: 'Accent color', kind: 'string', optional: true },
  { key: 'fontSize', label: 'Font size', kind: 'number', optional: true },
  { key: 'fontFamily', label: 'Font family', kind: 'string', optional: true },
];

/**
 * Script-meta inspector fields (decision 6): id/title/format/width/height/fps
 * + titleCard/endCard groups + stills. `setup` has a dedicated editor
 * (vault.files textareas; other setup keys read-only) and `scenes` is the
 * timeline itself — neither appears here.
 */
export const SCRIPT_META_FIELDS: FieldSpec[] = [
  { key: 'id', label: 'Id', kind: 'string' },
  { key: 'title', label: 'Title', kind: 'string' },
  {
    key: 'format',
    label: 'Format',
    kind: 'select',
    options: ACTION_ENUM_OPTIONS['script.format'],
  },
  { key: 'width', label: 'Width (px)', kind: 'number' },
  { key: 'height', label: 'Height (px)', kind: 'number' },
  { key: 'fps', label: 'FPS', kind: 'number' },
  ...CARD_FIELDS.map((f) => ({ ...f, key: `titleCard.${f.key}` })),
  ...CARD_FIELDS.map((f) => ({ ...f, key: `endCard.${f.key}` })),
  {
    key: 'stills.mode',
    label: 'Stills mode',
    kind: 'select',
    options: ACTION_ENUM_OPTIONS['stills.mode'],
    optional: true,
  },
  { key: 'stills.scale', label: 'Stills scale', kind: 'number', optional: true },
  { key: 'settings', label: 'Settings', kind: 'raw', optional: true },
  {
    key: 'corePlugins',
    label: 'Core plugins',
    kind: 'raw',
    optional: true,
    hidden: true, // structured UI on the editor's Vault page (plan 078)
  },
];

/** Action-type picker groups, mirroring docs/reference/actions.md sections.
 *  Plan 089 regrouping: the two Obsidian groups merged into one, and helper
 *  actions moved to the groups they belong with (move-cursor-to is a mouse
 *  action; open-and-focus/type-in-file are Obsidian workflow composites). */
export const ACTION_GROUPS: ReadonlyArray<{ group: string; types: readonly Action['type'][] }> = [
  { group: 'Text Input', types: ['type', 'press'] },
  {
    group: 'Mouse & Click',
    types: [
      'click',
      'right-click',
      'dblclick',
      'hover',
      'mouse-move',
      'mouse-click',
      'move-cursor-to',
      'fill',
      'select',
      'drag',
    ],
  },
  { group: 'Waiting', types: ['wait', 'wait-for', 'breakpoint'] },
  {
    group: 'Obsidian',
    types: [
      'command',
      'open-file',
      'focus-editor',
      'open-and-focus',
      'type-in-file',
      'open-command-palette',
      'open-switcher',
      'toggle-view',
      'theme',
      'toggle-plugin',
      'focus-sidebar',
      'open-panel',
    ],
  },
  { group: 'Scrolling', types: ['scroll', 'scroll-to'] },
  { group: 'JavaScript Evaluation', types: ['evaluate'] },
  { group: 'Cursor Control', types: ['cursor-hide', 'cursor-show'] },
  { group: 'Overlays & Annotations', types: ['overlay-show', 'overlay-hide', 'highlight'] },
  { group: 'Screenshots', types: ['screenshot'] },
  { group: 'Transitions', types: ['transition'] },
];

/**
 * A minimal, valid action of `type` — required fields defaulted (empty
 * strings / 0 / the first enum member). Used by the editor's Add-action
 * picker; the user fills the rest via the inspector form.
 */
export function defaultAction(type: Action['type']): Action {
  const action: Record<string, unknown> = { type };
  for (const field of ACTION_FIELDS[type]) {
    if (field.optional) continue;
    switch (field.kind) {
      case 'number':
        action[field.key] = type === 'wait' ? 500 : 0;
        break;
      case 'select':
        action[field.key] = field.options?.[0] ?? '';
        break;
      case 'raw':
        action[field.key] = type === 'drag' ? '' : { x: 0, y: 0 };
        break;
      case 'boolean':
        action[field.key] = true;
        break;
      default:
        action[field.key] = '';
        break;
    }
  }
  // plan 085: every field of `theme` is optional, but the action must still DO
  // something (validateScriptModel rejects a no-op) — default to a mode flip.
  if (type === 'theme' && action.mode === undefined && action.theme === undefined) {
    action.mode = 'light';
  }
  return action as Action;
}

/** Keys an object carries that its schema (or shape) does not declare. */
export function unknownKeys(keys: readonly string[], known: readonly string[]): string[] {
  const knownSet = new Set(known);
  return keys.filter((k) => !knownSet.has(k));
}

/** Kebab-case id rule (plan 030, R2.2) — lowercase a-z/0-9, dash-separated. */
export const STILL_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Structural validation of an editor model (plan 035, decision 4a + the
 * plan-030 still-id rules). Returns one plain-language error per violation;
 * empty list = valid. Unknown keys are ALLOWED (the editor preserves them
 * verbatim); unknown action types are not.
 */
export function validateScriptModel(model: unknown): string[] {
  const errors: string[] = [];
  const m = model as Record<string, unknown> | null;
  if (!m || typeof m !== 'object' || Array.isArray(m)) {
    return ['model must be an object'];
  }
  if (typeof m.id !== 'string' || !m.id) errors.push('id must be a non-empty string');
  if (typeof m.title !== 'string' || !m.title) errors.push('title must be a non-empty string');
  if (m.format !== 'gif' && m.format !== 'mp4') {
    errors.push(`format must be 'gif' or 'mp4' (got ${JSON.stringify(m.format)})`);
  }
  for (const key of ['width', 'height', 'fps']) {
    if (typeof m[key] !== 'number' || !Number.isFinite(m[key])) {
      errors.push(`${key} must be a finite number`);
    }
  }
  if (!Array.isArray(m.scenes)) {
    return [...errors, 'scenes must be an array'];
  }

  const stills = m.stills as Record<string, unknown> | undefined;
  if (stills !== undefined) {
    if (stills.mode !== undefined && stills.mode !== 'only' && stills.mode !== 'with-video') {
      errors.push(`stills.mode must be 'only' or 'with-video' (got "${String(stills.mode)})"`);
    }
    if (stills.scale !== undefined) {
      const n = Number(stills.scale);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
        errors.push(
          `stills.scale must be a positive integer (got ${JSON.stringify(stills.scale)})`,
        );
      }
    }
  }

  const seenIds = new Map<string, string>();
  (m.scenes as unknown[]).forEach((scene, si) => {
    const label = `scene ${si + 1}`;
    const s = scene as Record<string, unknown> | null;
    if (!s || typeof s !== 'object' || Array.isArray(s)) {
      errors.push(`${label} must be an object`);
      return;
    }
    if (typeof s.id !== 'string' || !s.id) errors.push(`${label}: id must be a non-empty string`);
    if (typeof s.name !== 'string' || !s.name) {
      errors.push(`${label}: name must be a non-empty string`);
    }
    if (s.duration !== undefined && typeof s.duration !== 'number') {
      errors.push(`${label}: duration must be a number (seconds)`);
    }
    if (s.narration !== undefined && typeof s.narration !== 'string') {
      errors.push(`${label}: narration must be a string`);
    }
    if (!Array.isArray(s.actions)) {
      errors.push(`${label}: actions must be an array`);
      return;
    }
    (s.actions as unknown[]).forEach((action, ai) => {
      const a = action as Record<string, unknown> | null;
      const at = `scene ${si + 1} action ${ai + 1}`;
      if (!a || typeof a !== 'object' || Array.isArray(a)) {
        errors.push(`${at} must be an object`);
        return;
      }
      if (typeof a.type !== 'string' || !(a.type in ACTION_FIELDS)) {
        errors.push(`${at}: unknown action type ${JSON.stringify(a.type)}`);
        return;
      }
      for (const field of ACTION_FIELDS[a.type as Action['type']]) {
        const value = a[field.key];
        if (value === undefined) {
          if (!field.optional) errors.push(`${at}: missing required field "${field.key}"`);
          continue;
        }
        if (field.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
          errors.push(`${at}: "${field.key}" must be a number`);
        }
        if (
          (field.kind === 'string' || field.kind === 'selector' || field.kind === 'text') &&
          typeof value !== 'string'
        ) {
          errors.push(`${at}: "${field.key}" must be a string`);
        }
        if (
          !field.optional &&
          (field.kind === 'string' || field.kind === 'selector' || field.kind === 'text') &&
          value === ''
        ) {
          errors.push(`${at}: "${field.key}" must be a non-empty string`);
        }
        if (field.kind === 'boolean' && typeof value !== 'boolean') {
          errors.push(`${at}: "${field.key}" must be a boolean`);
        }
        if (field.kind === 'select' && !field.options?.includes(String(value))) {
          errors.push(
            `${at}: "${field.key}" must be one of ${field.options?.join(', ')} (got ${JSON.stringify(value)})`,
          );
        }
      }
      // Plan 101: `overlay-show` style is a closed shape — unknown sub-keys
      // fail loud (Invariant 6). Deliberate asymmetry: invalid CSS VALUES do
      // not fail here — they fall back per-property at render (the cards.ts
      // precedent); CSS validity is a browser judgment, not a validator one.
      if (a.type === 'overlay-show' && a.style !== undefined) {
        const style = a.style as Record<string, unknown> | null;
        if (!style || typeof style !== 'object' || Array.isArray(style)) {
          errors.push(`${at}: "style" must be an object { fontSize, color, background }`);
        } else {
          const allowed = ['fontSize', 'color', 'background'];
          for (const key of Object.keys(style)) {
            if (!allowed.includes(key)) {
              errors.push(
                `${at}: "style" has unknown key(s) "${key}" — allowed: fontSize, color, background`,
              );
            }
          }
          if (
            style.fontSize !== undefined &&
            (typeof style.fontSize !== 'number' ||
              !Number.isFinite(style.fontSize) ||
              style.fontSize <= 0)
          ) {
            errors.push(`${at}: "style.fontSize" must be a positive finite number (px)`);
          }
          for (const key of ['color', 'background'] as const) {
            if (style[key] !== undefined && (typeof style[key] !== 'string' || !style[key])) {
              errors.push(`${at}: "style.${key}" must be a non-empty string`);
            }
          }
        }
      }
      // plan 085: a `theme` action must do something — flip the base mode,
      // select an installed CSS theme, or both. Neither is a silent no-op.
      if (a.type === 'theme' && a.mode === undefined && a.theme === undefined) {
        errors.push(
          `${at}: theme action needs "mode" (light/dark) or "theme" (installed CSS theme name)`,
        );
      }
      // Plan-030 stable-id rules: kebab-case + unique across the whole script.
      if (a.type === 'screenshot' && typeof a.id === 'string' && a.id) {
        if (!STILL_ID_RE.test(a.id)) {
          errors.push(
            `${at}: screenshot id "${a.id}" is invalid — use lowercase kebab-case (a-z, 0-9, dashes)`,
          );
        }
        if (seenIds.has(a.id)) {
          errors.push(
            `${at}: duplicate screenshot id "${a.id}" (first used in ${seenIds.get(a.id)}) — ids must be unique across the script`,
          );
        } else {
          seenIds.set(a.id, `scene ${si + 1}`);
        }
      }
    });
  });

  return errors;
}

/**
 * Canonical JSON: object keys sorted recursively — the semantic-equality
 * form used for the save round-trip check and the client's dirty flag.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}
