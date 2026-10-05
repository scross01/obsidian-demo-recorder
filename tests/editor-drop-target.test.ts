import { describe, it, expect } from 'vitest';
import {
  insertionIndexAt,
  markerX,
  trackAtPoint,
  type ClipRect,
  type TrackRect,
} from '../editor/src/drop-target.js';

/**
 * Drop-target math (plan 069): the live insertion rule and the actual drop
 * must read the SAME functions. These tests pin the rule — a change here is a
 * change to where a user's drag lands, and the indicator cannot be allowed to
 * disagree with the drop.
 */

const clips: ClipRect[] = [
  { left: 100, width: 50 },
  { left: 300, width: 50 },
  { left: 500, width: 50 },
];

const rows: TrackRect[] = [
  { sceneIndex: 0, top: 0, bottom: 72, left: 150 },
  { sceneIndex: 1, top: 73, bottom: 145, left: 150 },
];

describe('insertionIndexAt (plan 069)', () => {
  it('returns 0 for an empty track', () => {
    expect(insertionIndexAt([], 999)).toBe(0);
  });

  it('returns 0 when the pointer is before every centre', () => {
    expect(insertionIndexAt(clips, 50)).toBe(0);
  });

  it('returns 1 when the pointer is between clip 0 and clip 1', () => {
    expect(insertionIndexAt(clips, 200)).toBe(1);
  });

  it('returns n when the pointer is past every centre', () => {
    expect(insertionIndexAt(clips, 900)).toBe(3);
  });

  it('inserts BEFORE a clip when the pointer is dead-centre on it (strict-left rule)', () => {
    // Centre of clip 0 is 125; the rule is strict <, so a dead-centre pointer
    // does not count the clip — the index lands before it. This preserves the
    // drop rule the board has always used.
    expect(insertionIndexAt(clips, 125)).toBe(0);
  });

  it('does not count a zero-width rect', () => {
    const withGhost: ClipRect[] = [{ left: 0, width: 0 }, ...clips];
    expect(insertionIndexAt(withGhost, 200)).toBe(1);
  });
});

describe('markerX (plan 069)', () => {
  it('follows the pointer on an empty track (no slot to show)', () => {
    expect(markerX([], 0, 777)).toBe(777);
  });

  it("anchors to the first clip's left edge for index 0", () => {
    expect(markerX(clips, 0, 999)).toBe(100);
  });

  it("anchors to the last clip's right edge for an append", () => {
    expect(markerX(clips, 3, 100)).toBe(550);
  });

  it("anchors to the indexed clip's left edge mid-track", () => {
    expect(markerX(clips, 1, 999)).toBe(300);
  });

  it('clamps a negative index like 0', () => {
    expect(markerX(clips, -1, 999)).toBe(100);
  });
});

describe('trackAtPoint (plan 069)', () => {
  it('returns the row containing the point', () => {
    expect(trackAtPoint(rows, 400, 30)?.sceneIndex).toBe(0);
    expect(trackAtPoint(rows, 400, 100)?.sceneIndex).toBe(1);
  });

  it('falls back to the vertically-nearest row within 30px', () => {
    expect(trackAtPoint(rows, 400, 83)?.sceneIndex).toBe(1); // 10px below row 0
  });

  it('returns null beyond the 30px fallback', () => {
    expect(trackAtPoint(rows, 400, 176)).toBeNull(); // 31px below row 1
  });

  it('lands a far-left drop in the row whose y-range contains it (header-strip drop)', () => {
    // x far left of the rows (over the 150px header column): the x-grace
    // rejects the containment branch, but the nearest-row fallback still
    // resolves to the row at that y — the original picker's behavior.
    expect(trackAtPoint(rows, 0, 30)?.sceneIndex).toBe(0);
  });

  it('counts a point just left of a row as over that row (within the grace)', () => {
    expect(trackAtPoint(rows, 130, 30)?.sceneIndex).toBe(0);
  });
});
