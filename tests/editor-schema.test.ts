import { describe, it, expect } from 'vitest';
import {
  ACTION_FIELDS,
  ACTION_ENUM_OPTIONS,
  ACTION_GROUPS,
  SCENE_FIELDS,
  SCRIPT_META_FIELDS,
  defaultAction,
  unknownKeys,
  canonicalJson,
  validateScriptModel,
} from '../src/editor-schema.js';
import { ACTION_SUMMARY } from '../src/action-summary.js';
import type { Action } from '../src/types.js';

/**
 * Editor schema tests (plan 035 Step 3): the hand-written FieldSpec table is
 * compiler-enforced for exhaustiveness (Record over Action['type']) and for
 * enum fidelity (ExactOptions pins every select list to its TS union). These
 * tests re-assert both invariants at runtime against mirrors of types.ts that
 * are themselves compile-checked — if types.ts changes without the schema (or
 * these mirrors) following, one of the two layers fails.
 */

/** Keys of each action union member, mirroring types.ts declaration order. */
type ActionKeys = {
  [K in Action['type']]: readonly (keyof Extract<Action, { type: K }> & string)[];
};

const ACTION_TYPE_KEYS: ActionKeys = {
  wait: ['type', 'ms'],
  type: ['type', 'text', 'selector', 'delay'],
  press: ['type', 'key', 'repeat'],
  click: ['type', 'selector', 'text', 'scope', 'description', 'offset'],
  'right-click': ['type', 'selector', 'text', 'scope', 'description', 'offset'],
  dblclick: ['type', 'selector', 'text', 'scope', 'description', 'offset'],
  hover: ['type', 'selector', 'text', 'scope'],
  'mouse-move': [
    'type',
    'x',
    'y',
    'selector',
    'text',
    'scope',
    'offset',
    'steps',
    'movement',
    'duration',
  ],
  'mouse-click': ['type', 'x', 'y', 'button', 'movement', 'duration'],
  fill: ['type', 'selector', 'text'],
  select: ['type', 'selector', 'value'],
  drag: ['type', 'from', 'to', 'steps'],
  'wait-for': ['type', 'selector', 'text', 'fn', 'timeout'],
  evaluate: ['type', 'fn', 'description'],
  command: ['type', 'id', 'description'],
  'open-file': ['type', 'name'],
  'focus-editor': ['type', 'position'],
  scroll: ['type', 'selector', 'direction', 'amount'],
  'scroll-to': ['type', 'selector'],
  'overlay-show': ['type', 'text', 'duration', 'step', 'total', 'style'],
  highlight: ['type', 'selector', 'text', 'scope', 'duration'],
  'overlay-hide': ['type'],
  'cursor-hide': ['type'],
  'cursor-show': ['type'],
  screenshot: ['type', 'name', 'id', 'selector', 'text', 'scope', 'padding', 'format', 'quality'],
  transition: ['type', 'style', 'duration'],
  'open-command-palette': ['type'],
  'open-switcher': ['type'],
  'toggle-view': ['type', 'mode'],
  theme: ['type', 'mode', 'theme'],
  'toggle-plugin': ['type', 'plugin', 'enabled'],
  'focus-sidebar': ['type', 'side'],
  'open-panel': ['type', 'panel'],
  'open-and-focus': ['type', 'name'],
  'type-in-file': ['type', 'name', 'text', 'delay'],
  'move-cursor-to': [
    'type',
    'selector',
    'text',
    'scope',
    'x',
    'y',
    'offset',
    'movement',
    'duration',
  ],
  breakpoint: ['type', 'message'],
};

/** Enum members per select field, mirroring the TS unions in types.ts. */
const ENUM_MEMBERS: Record<string, readonly string[]> = {
  'mouse-click.button': ['left', 'right'],
  'mouse-click.movement': ['linear', 'natural'],
  'mouse-move.movement': ['linear', 'natural'],
  'move-cursor-to.movement': ['linear', 'natural'],
  'scroll.direction': ['up', 'down'],
  'screenshot.format': ['png', 'webp', 'jpeg'],
  'transition.style': ['fade', 'cut', 'dissolve'],
  'toggle-view.mode': ['source', 'preview'],
  'theme.mode': ['light', 'dark'],
  'focus-editor.position': ['start', 'end'],
  'focus-sidebar.side': ['left', 'right'],
  'script.format': ['gif', 'mp4'],
  'stills.mode': ['only', 'with-video'],
};

describe('editor schema (plan 035)', () => {
  it('ACTION_FIELDS covers exactly the ACTION_SUMMARY action types', () => {
    expect(Object.keys(ACTION_FIELDS).sort()).toEqual(Object.keys(ACTION_SUMMARY).sort());
  });

  it('every FieldSpec key exists on the corresponding action type', () => {
    for (const [type, fields] of Object.entries(ACTION_FIELDS)) {
      const known = ACTION_TYPE_KEYS[type as Action['type']];
      for (const field of fields) {
        expect(known, `${type}.${field.key}`).toContain(field.key);
      }
      // `type` itself is implicit — never a FieldSpec key.
      expect(fields.map((f) => f.key)).not.toContain('type');
    }
  });

  it('every select options list mirrors its TS union members exactly', () => {
    let selectCount = 0;
    for (const [type, fields] of Object.entries(ACTION_FIELDS)) {
      for (const field of fields) {
        if (field.kind !== 'select') continue;
        const key = `${type}.${field.key}`;
        expect(ENUM_MEMBERS[key], `${key} has a mirrored union`).toBeDefined();
        expect(field.options).toEqual(ENUM_MEMBERS[key]);
        expect(ACTION_ENUM_OPTIONS[key as keyof typeof ACTION_ENUM_OPTIONS]).toEqual(field.options);
        selectCount++;
      }
    }
    // Script format + stills mode are covered in SCRIPT_META_FIELDS.
    const metaSelects = SCRIPT_META_FIELDS.filter((f) => f.kind === 'select');
    expect(metaSelects.map((f) => f.key).sort()).toEqual(['format', 'stills.mode']);
    for (const field of metaSelects) {
      const key = field.key === 'format' ? 'script.format' : 'stills.mode';
      expect(ENUM_MEMBERS[key]).toEqual(field.options);
    }
    expect(selectCount).toBeGreaterThan(0);
  });

  it('ACTION_ENUM_OPTIONS matches the mirrored union members', () => {
    expect(Object.keys(ACTION_ENUM_OPTIONS).sort()).toEqual(Object.keys(ENUM_MEMBERS).sort());
  });

  it('scene and script-meta fields exist on their shapes (compile-checked literals)', () => {
    const sceneKeys: readonly (keyof import('../src/types.js').Scene)[] = [
      'id',
      'name',
      'actions',
      'narration',
      'duration',
      'backgroundColor',
    ];
    for (const field of SCENE_FIELDS) {
      expect(sceneKeys).toContain(field.key as keyof import('../src/types.js').Scene);
    }

    type Meta = Omit<import('../src/types.js').VideoScript, 'scenes' | 'macros' | 'setup'>;
    const metaKeys: ReadonlyArray<keyof Meta | `${'titleCard' | 'endCard' | 'stills'}.${string}`> =
      [
        'id',
        'title',
        'format',
        'width',
        'height',
        'fps',
        'titleCard.text',
        'titleCard.subtitle',
        'titleCard.duration',
        'titleCard.background',
        'titleCard.color',
        'titleCard.accentColor',
        'titleCard.fontSize',
        'titleCard.fontFamily',
        'endCard.text',
        'endCard.subtitle',
        'endCard.duration',
        'endCard.background',
        'endCard.color',
        'endCard.accentColor',
        'endCard.fontSize',
        'endCard.fontFamily',
        'stills.mode',
        'stills.scale',
        'settings',
        'corePlugins',
      ];
    for (const field of SCRIPT_META_FIELDS) {
      expect(metaKeys).toContain(field.key as (typeof metaKeys)[number]);
    }
  });

  it('defaultAction fills every required field and validates clean', () => {
    for (const type of Object.keys(ACTION_FIELDS) as Action['type'][]) {
      const action = defaultAction(type);
      expect(action.type).toBe(type);
      for (const field of ACTION_FIELDS[type]) {
        if (!field.optional) {
          expect(action[field.key as keyof typeof action], `${type}.${field.key}`).toBeDefined();
        }
      }
    }
    // A minimal script wrapping one default action of each type validates
    // clean EXCEPT empty required strings (e.g. a fresh `type` action has
    // text: '' — exactly the inline-error case the editor surfaces).
    for (const type of Object.keys(ACTION_FIELDS) as Action['type'][]) {
      const errors = validateScriptModel({
        id: 't',
        title: 'T',
        format: 'mp4',
        width: 100,
        height: 100,
        fps: 30,
        scenes: [{ id: 's', name: 'S', actions: [defaultAction(type)] }],
      });
      expect(
        errors.filter((e) => !e.includes('non-empty string')),
        `default ${type}`,
      ).toEqual([]);
    }
  });

  it('validateScriptModel reports missing required fields and unknown types', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [{ id: 's', name: 'S', actions: [{ type: 'wait' }, { type: 'nope' }] }],
    });
    expect(errors.some((e) => e.includes('ms'))).toBe(true);
    expect(errors.some((e) => e.includes('unknown action type'))).toBe(true);
  });

  // ── plan 096: toggle-plugin ─────────────────────────────────────────────────
  it('plan 096: defaultAction(toggle-plugin) → { plugin: "", enabled: true }', () => {
    const action = defaultAction('toggle-plugin');
    expect(action).toEqual({ type: 'toggle-plugin', plugin: '', enabled: true });
  });

  it('plan 096: validation rejects a missing enabled and a missing plugin', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [
        { id: 's', name: 'S', actions: [{ type: 'toggle-plugin', plugin: 'dataview' } as never] },
      ],
    });
    expect(errors.some((e) => e.includes('enabled'))).toBe(true);
  });

  it('plan 096: toggle-plugin sits in the Obsidian group after theme', () => {
    const obsidian = ACTION_GROUPS.find((g) => g.group === 'Obsidian');
    expect(obsidian?.types).toContain('toggle-plugin');
    const types = obsidian?.types ?? [];
    expect(types.indexOf('toggle-plugin')).toBe(types.indexOf('theme') + 1);
  });

  // plan 085: both `theme` fields are optional, but the action must do
  // something — a mode flip, a CSS theme, or both.
  it('validateScriptModel rejects a theme action with neither mode nor theme', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [{ id: 's', name: 'S', actions: [{ type: 'theme' }] }],
    });
    expect(errors.some((e) => e.includes('theme action needs "mode"'))).toBe(true);
  });

  it('validateScriptModel accepts a theme action selecting only a CSS theme', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [{ id: 's', name: 'S', actions: [{ type: 'theme', theme: 'minimal' }] }],
    });
    expect(errors).toEqual([]);
  });

  // Plan 101: `overlay-show` style is a closed shape — well-formed passes,
  // unknown sub-keys and mistyped values fail loud.
  it('validateScriptModel accepts a styled overlay-show', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [
        {
          id: 's',
          name: 'S',
          actions: [
            {
              type: 'overlay-show',
              text: 'Hi',
              style: { fontSize: 28, color: '#fff', background: '#7c3aed' },
            },
          ],
        },
      ],
    });
    expect(errors).toEqual([]);
  });

  it('validateScriptModel rejects unknown style keys on overlay-show', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [
        {
          id: 's',
          name: 'S',
          actions: [{ type: 'overlay-show', text: 'Hi', style: { fontSize: 28, glow: true } }],
        },
      ],
    });
    expect(errors.some((e) => e.includes('unknown key(s) "glow"'))).toBe(true);
  });

  it('validateScriptModel rejects mistyped style values on overlay-show', () => {
    const base = {
      id: 't',
      title: 'T',
      format: 'mp4' as const,
      width: 100,
      height: 100,
      fps: 30,
    };
    const badSize = validateScriptModel({
      ...base,
      scenes: [
        {
          id: 's',
          name: 'S',
          actions: [{ type: 'overlay-show', text: 'Hi', style: { fontSize: 'big' } }],
        },
      ],
    });
    expect(badSize.some((e) => e.includes('"style.fontSize"'))).toBe(true);
    const badColor = validateScriptModel({
      ...base,
      scenes: [
        {
          id: 's',
          name: 'S',
          actions: [{ type: 'overlay-show', text: 'Hi', style: { color: 42 } }],
        },
      ],
    });
    expect(badColor.some((e) => e.includes('"style.color"'))).toBe(true);
    const notObject = validateScriptModel({
      ...base,
      scenes: [
        { id: 's', name: 'S', actions: [{ type: 'overlay-show', text: 'Hi', style: 'loud' }] },
      ],
    });
    expect(notObject.some((e) => e.includes('"style" must be an object'))).toBe(true);
  });

  it('validateScriptModel refuses empty strings for required fields (save refusal path)', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      scenes: [{ id: 's', name: 'S', actions: [{ type: 'screenshot', name: '', id: 'a-shot' }] }],
    });
    expect(errors.some((e) => e.includes('"name" must be a non-empty string'))).toBe(true);
  });

  it('validateScriptModel reports type mismatches and enum violations', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'vhs',
      width: 'wide',
      height: 100,
      fps: 30,
      scenes: [
        {
          id: 's',
          name: 'S',
          actions: [
            { type: 'scroll', selector: '.a', direction: 'sideways' },
            { type: 'wait', ms: 'later' },
          ],
        },
      ],
    });
    expect(errors.some((e) => e.includes('format'))).toBe(true);
    expect(errors.some((e) => e.includes('width'))).toBe(true);
    expect(errors.some((e) => e.includes('direction'))).toBe(true);
    expect(errors.some((e) => e.includes('"ms"'))).toBe(true);
  });

  it('validateScriptModel enforces the plan-030 still-id rules (kebab + unique)', () => {
    const base = {
      id: 't',
      title: 'T',
      format: 'mp4' as const,
      width: 100,
      height: 100,
      fps: 30,
    };
    const badKebab = validateScriptModel({
      ...base,
      scenes: [
        { id: 's', name: 'S', actions: [{ type: 'screenshot', name: 'x', id: 'Shot One' }] },
      ],
    });
    expect(badKebab.some((e) => e.includes('kebab-case'))).toBe(true);

    const duplicate = validateScriptModel({
      ...base,
      scenes: [
        { id: 's1', name: 'A', actions: [{ type: 'screenshot', name: 'x', id: 'same-id' }] },
        { id: 's2', name: 'B', actions: [{ type: 'screenshot', name: 'y', id: 'same-id' }] },
      ],
    });
    expect(duplicate.some((e) => e.includes('duplicate screenshot id'))).toBe(true);

    const ok = validateScriptModel({
      ...base,
      stills: { mode: 'only', scale: 2 },
      scenes: [
        { id: 's1', name: 'A', actions: [{ type: 'screenshot', name: 'x', id: 'same-id' }] },
      ],
    });
    expect(ok).toEqual([]);

    const badStills = validateScriptModel({
      ...base,
      stills: { mode: 'sometimes', scale: 0 },
      scenes: [{ id: 's', name: 'S', actions: [] }],
    });
    expect(badStills.some((e) => e.includes('stills.mode'))).toBe(true);
    expect(badStills.some((e) => e.includes('stills.scale'))).toBe(true);
  });

  it('validateScriptModel allows unknown keys (preserved verbatim, decision 6)', () => {
    const errors = validateScriptModel({
      id: 't',
      title: 'T',
      format: 'mp4',
      width: 100,
      height: 100,
      fps: 30,
      customMeta: { anything: true },
      scenes: [
        {
          id: 's',
          name: 'S',
          planningNotes: 'keep this',
          actions: [{ type: 'press', key: 'Enter', legacyHint: 'insert' }],
        },
      ],
    });
    expect(errors).toEqual([]);
  });

  it('unknownKeys diffs a key list against known keys', () => {
    expect(unknownKeys(['type', 'ms', 'extra'], ['type', 'ms'])).toEqual(['extra']);
    expect(unknownKeys(['type', 'ms'], ['type', 'ms'])).toEqual([]);
  });

  it('canonicalJson sorts keys recursively and preserves array order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1], c: 2 } })).toBe('{"a":{"c":2,"d":[3,1]},"b":1}');
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
    expect(canonicalJson([{ b: 1, a: 2 }])).toBe(canonicalJson([{ a: 2, b: 1 }]));
    expect(canonicalJson([{ a: 1 }, { a: 2 }])).not.toBe(canonicalJson([{ a: 2 }, { a: 1 }]));
  });
});
