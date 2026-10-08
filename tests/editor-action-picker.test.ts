import { describe, it, expect } from 'vitest';
import {
  ACTION_GROUPS,
  ACTION_FIELDS,
  defaultAction,
  validateScriptModel,
} from '../src/editor-schema.js';
import { ACTION_ICONS } from '../editor/src/action-icons.js';
import { filterGroups } from '../editor/src/picker-filter.js';
import type { Action, VideoScript } from '../src/types.js';

/**
 * Picker derivation invariant (plan 083): the `+ act` picker and the left
 * palette (plan 084) derive their rows from ACTION_GROUPS, never a
 * hand-maintained list — a new action type must appear in every picker
 * automatically. These tests pin that coverage so a type added to types.ts
 * without schema/icon entries fails here, not silently in the UI.
 */

const allTypes = new Set<Action['type']>(ACTION_GROUPS.flatMap((g) => g.types));
const knownTypes = Object.keys(ACTION_FIELDS) as Action['type'][];

/** Minimal valid model, for the suggestion-does-not-validate assertions. */
function minimalModel(): Pick<
  VideoScript,
  'id' | 'title' | 'format' | 'width' | 'height' | 'fps'
> & {
  scenes: VideoScript['scenes'];
} {
  return {
    id: 'demo',
    title: 'Demo',
    format: 'mp4',
    width: 1024,
    height: 640,
    fps: 30,
    scenes: [],
  };
}

describe('action picker regrouping (plan 089)', () => {
  const groups = ACTION_GROUPS.map((g) => g.group);
  it('the two Obsidian groups merged into one and Helper Actions is gone', () => {
    expect(groups).toContain('Obsidian');
    expect(groups.filter((g) => g.toLowerCase().includes('obsidian'))).toEqual(['Obsidian']);
    expect(groups).not.toContain('Helper Actions');
    expect(groups).not.toContain('Obsidian-Specific Actions');
  });

  it('each type appears in exactly one group', () => {
    const types = ACTION_GROUPS.flatMap((g) => g.types);
    expect(new Set(types).size).toBe(types.length);
  });

  it('move-cursor-to sits with the mouse actions', () => {
    const g = ACTION_GROUPS.find((x) => x.types.includes('move-cursor-to'));
    expect(g?.group).toBe('Mouse & Click');
  });

  it('press.key and open-panel.panel carry suggested values (plan 089)', () => {
    const pressKey = ACTION_FIELDS.press.find((f) => f.key === 'key');
    const openPanel = ACTION_FIELDS['open-panel'].find((f) => f.key === 'panel');
    expect(pressKey?.suggestedOptions).toContain('ArrowDown');
    expect(pressKey?.suggestedOptions).toContain('Enter');
    expect(openPanel?.suggestedOptions).toEqual([
      'backlinks',
      'outline',
      'tags',
      'bookmarks',
      'graph',
      'search',
    ]);
  });

  it('suggestions stay guidance: validation still accepts arbitrary key/panel strings', () => {
    expect(
      validateScriptModel({
        ...minimalModel(),
        scenes: [{ id: 's1', name: 'S', actions: [{ type: 'press', key: 'F13' }] }],
      } as never),
    ).toEqual([]);
  });
});

describe('action picker derivation (plan 083)', () => {
  it('ACTION_GROUPS covers every action type in ACTION_FIELDS', () => {
    const missing = knownTypes.filter((t) => !allTypes.has(t));
    expect(missing).toEqual([]);
  });

  it('ACTION_GROUPS has no type that is absent from ACTION_FIELDS', () => {
    const known = new Set(knownTypes);
    const extra = [...allTypes].filter((t) => !known.has(t));
    expect(extra).toEqual([]);
  });

  it('every action type has a Lucide icon entry (Record exhaustiveness)', () => {
    // ACTION_ICONS is Record<Action['type'], IconComponent> — typecheck fails
    // on a missing entry, but the Record's KEYS are still asserted here so a
    // cast or any-typed bypass shows up at test time too.
    const iconed = new Set(Object.keys(ACTION_ICONS));
    const noIcon = knownTypes.filter((t) => !iconed.has(t));
    expect(noIcon).toEqual([]);
  });

  it('defaultAction(type) returns a valid minimal action for every picker row', () => {
    for (const t of allTypes) {
      const a = defaultAction(t);
      expect(a.type).toBe(t);
    }
  });
});

describe('action picker search filter (plan 086)', () => {
  it('empty/null query shows every group and type unchanged', () => {
    for (const q of ['', '   ', null]) {
      const groups = filterGroups(q, ACTION_GROUPS);
      expect(groups.map((g) => g.group)).toEqual(ACTION_GROUPS.map((g) => g.group));
      expect(groups.flatMap((g) => g.types)).toEqual([...allTypes]);
    }
  });

  it('substring match is case-insensitive on the type name', () => {
    const groups = filterGroups('SCREE', ACTION_GROUPS);
    const types = groups.flatMap((g) => g.types);
    expect(types).toContain('screenshot');
    expect(types.every((t) => t.toLowerCase().includes('scree'))).toBe(true);
  });

  it('groups with no matches are hidden', () => {
    const groups = filterGroups('screenshot', ACTION_GROUPS);
    expect(groups.map((g) => g.group)).toEqual(['Screenshots']);
  });

  it('every type remains reachable through some query (filter cannot strand a type)', () => {
    for (const t of allTypes) {
      const reachable = filterGroups(t, ACTION_GROUPS).flatMap((g) => g.types);
      expect(reachable).toContain(t);
    }
  });
});
