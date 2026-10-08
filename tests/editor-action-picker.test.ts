import { describe, it, expect } from 'vitest';
import { ACTION_GROUPS, ACTION_FIELDS, defaultAction } from '../src/editor-schema.js';
import { ACTION_ICONS } from '../editor/src/action-icons.js';
import { filterGroups } from '../editor/src/picker-filter.js';
import type { Action } from '../src/types.js';

/**
 * Picker derivation invariant (plan 083): the `+ act` picker and the left
 * palette (plan 084) derive their rows from ACTION_GROUPS, never a
 * hand-maintained list — a new action type must appear in every picker
 * automatically. These tests pin that coverage so a type added to types.ts
 * without schema/icon entries fails here, not silently in the UI.
 */

const allTypes = new Set<Action['type']>(ACTION_GROUPS.flatMap((g) => g.types));
const knownTypes = Object.keys(ACTION_FIELDS) as Action['type'][];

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
