import { describe, it, expect } from 'vitest';
import { buildTimeline } from '../editor/src/timeline.js';
import type { VideoScript } from '../src/types.js';

/**
 * Timeline model tests (plan 045): the track model is plain TypeScript, so
 * these run under node vitest with no DOM. The fixture's numbers were
 * characterized against the pre-refactor buildTimeline — totalMs and
 * scenesEndMs are pinned byte-identical across the scene-relative-rows
 * refactor; what changed is track composition (overlays live in their scene
 * row) and each track's exposed time origin (startMs).
 */

const model = {
  id: 'char',
  title: 'Char',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'T', duration: 2 },
  scenes: [
    {
      id: 's1',
      name: 'one',
      actions: [
        { type: 'open-file', name: 'A' },
        { type: 'overlay-show', text: 'Ctrl+S', duration: 2000 },
        { type: 'wait', ms: 500 },
      ],
      duration: 1,
    },
    {
      id: 's2',
      name: 'two',
      actions: [
        { type: 'click', selector: '.x' },
        { type: 'wait-for', selector: '.y' },
      ],
    },
  ],
  endCard: { text: 'E', duration: 3 },
} as unknown as VideoScript;

describe('timeline model (plan 045 scene-relative rows)', () => {
  it('keeps program totals byte-identical to the pre-refactor characterization', () => {
    const built = buildTimeline(model);
    // Characterized at 1a97ca4 (npx tsx over the pre-refactor model builder).
    expect(built.totalMs).toBe(12900);
    expect(built.scenesEndMs).toBe(9900);
  });

  it('exposes each track’s time origin via startMs', () => {
    const built = buildTimeline(model);
    const cards = built.tracks.find((t) => t.id === 'cards');
    const scene0 = built.tracks.find((t) => t.id === 'scene:0');
    const scene1 = built.tracks.find((t) => t.id === 'scene:1');
    expect(cards?.startMs).toBe(0); // the program row stays absolute
    expect(scene0?.startMs).toBe(2000); // after the 2s title card
    expect(scene1?.startMs).toBe(7900); // after scene 1's full span (5.9s)
  });

  it('renders overlays inside their scene row — the overlays track is gone', () => {
    const built = buildTimeline(model);
    expect(built.tracks.find((t) => t.id === 'overlays')).toBeUndefined();
    const scene0 = built.tracks.find((t) => t.id === 'scene:0');
    const overlay = scene0?.clips.find((c) => c.kind === 'overlay');
    expect(overlay).toBeDefined();
    // Same absolute slot the old overlays-track copy occupied (and the same
    // clock slot the action clip took — estimateActionMs drives the row).
    expect(overlay?.startMs).toBe(2800);
    expect(overlay?.sceneIndex).toBe(0);
    expect(overlay?.action?.type).toBe('overlay-show');
    // Exactly one clip for the overlay-show action in the row.
    const sameSlot = scene0?.clips.filter((c) => c.startMs === 2800) ?? [];
    expect(sameSlot).toHaveLength(1);
  });

  it('positions scene clips at absolute startMs (the view subtracts track.startMs)', () => {
    const built = buildTimeline(model);
    const scene1 = built.tracks.find((t) => t.id === 'scene:1');
    const first = scene1?.clips[0];
    expect(first?.startMs).toBe(7900);
    // Scene-relative position is startMs - track.startMs = 0: the row starts
    // at its own zero.
    expect(first!.startMs - scene1!.startMs).toBe(0);
  });
});
