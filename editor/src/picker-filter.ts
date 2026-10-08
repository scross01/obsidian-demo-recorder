/**
 * Plan 086: the action-picker search filter as a pure function. Lives in a
 * Vue-free module (like timeline.ts / selection.ts) so node vitest can pin
 * the exact rule the UI uses. Case-insensitive substring match on the type
 * name; empty groups are hidden; an empty query matches everything.
 */
import type { Action } from '../../src/types.js';

export type PickerGroup = { group: string; types: readonly Action['type'][] };

export function filterGroups(
  query: string | null,
  groups: readonly PickerGroup[],
): Array<{ group: string; types: Action['type'][] }> {
  const q = (query ?? '').trim().toLowerCase();
  if (!q) return groups.map((g) => ({ group: g.group, types: [...g.types] }));
  return groups
    .map((g) => ({ group: g.group, types: g.types.filter((t) => t.toLowerCase().includes(q)) }))
    .filter((g) => g.types.length > 0);
}
