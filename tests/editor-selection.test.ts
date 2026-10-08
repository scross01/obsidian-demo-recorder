import { describe, it, expect } from 'vitest';
import { selectionForClip } from '../editor/src/selection.js';
import { buildTimeline } from '../editor/src/timeline.js';
import type { VideoScript } from '../src/types.js';

/**
 * Clip-click → selection mapping tests (plan 080). The bug: a key-overlay
 * clip fell into App.vue's else-to-meta fallback, so clicking it opened the
 * script-meta pane instead of the overlay-show action's fields. The mapping
 * now lives in a pure function with an exhaustive switch — a new clip kind
 * fails typecheck until it has a branch.
 */

const model = {
  id: 'demo',
  title: 'Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'Title', duration: 2 },
  scenes: [
    {
      id: 's1',
      name: 'one',
      actions: [
        { type: 'click', selector: '.x' },
        { type: 'overlay-show', text: '⌘K opens the palette', align: 'top' },
        { type: 'wait', ms: 400 },
      ],
    },
  ],
  endCard: { text: 'End', duration: 1 },
} as unknown as VideoScript;

const built = buildTimeline(model);
const allClips = built.tracks.flatMap((t) => t.clips);

describe('selectionForClip (plan 080)', () => {
  it('maps an overlay clip to its overlay-show action, not script meta', () => {
    const overlay = allClips.find((c) => c.kind === 'overlay');
    expect(overlay).toBeDefined();
    expect(overlay!.sceneIndex).toBe(0);
    expect(overlay!.actionIndex).toBe(1);
    expect(selectionForClip(overlay!)).toEqual({
      kind: 'action',
      sceneIndex: 0,
      actionIndex: 1,
    });
  });

  it('keeps action clips mapping to their action', () => {
    const action = allClips.find((c) => c.kind === 'action');
    expect(action).toBeDefined();
    expect(selectionForClip(action!)).toEqual({
      kind: 'action',
      sceneIndex: 0,
      actionIndex: 0,
    });
  });

  it('keeps the title card mapping to the titleCard meta sub-tab', () => {
    const card = allClips.find((c) => c.kind === 'card' && c.id === 'card:title');
    expect(card).toBeDefined();
    expect(selectionForClip(card!)).toEqual({ kind: 'meta', card: 'titleCard' });
  });

  it('keeps the end card mapping to the endCard meta sub-tab', () => {
    const card = allClips.find((c) => c.kind === 'card' && c.id === 'card:end');
    expect(card).toBeDefined();
    expect(selectionForClip(card!)).toEqual({ kind: 'meta', card: 'endCard' });
  });

  it('keeps dead gaps mapping to the dead selection', () => {
    const dead = allClips.find((c) => c.kind === 'dead');
    expect(dead).toBeDefined();
    expect(selectionForClip(dead!)).toEqual({ kind: 'dead', sceneIndex: 0 });
  });
});
