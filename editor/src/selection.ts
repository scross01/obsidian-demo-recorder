/**
 * Clip-click → inspector selection mapping (plan 080). Extracted from
 * App.vue's onSelect so the mapping is a pure, directly tested function —
 * the `else`-to-meta fallback there is exactly what sent key-overlay clicks
 * to the script-meta pane. The switch over `Clip['kind']` is exhaustive: a
 * new clip kind fails typecheck here until it has a branch.
 */
import type { Selection } from './store';
import type { Clip } from './timeline';

export function selectionForClip(clip: Clip): Selection {
  switch (clip.kind) {
    case 'action':
    case 'overlay':
      // An overlay clip IS an overlay-show action's clip (timeline.ts pushes
      // sceneIndex/actionIndex onto it) — select the action, not script meta.
      return { kind: 'action', sceneIndex: clip.sceneIndex, actionIndex: clip.actionIndex };
    case 'card':
      // Cards are script-meta fields; land on their sub-tab (plan 077).
      return { kind: 'meta', card: clip.id === 'card:title' ? 'titleCard' : 'endCard' };
    case 'dead':
      // A gap has no settings — the selection acknowledges focus (plan 071).
      return { kind: 'dead', sceneIndex: clip.sceneIndex };
  }
}
