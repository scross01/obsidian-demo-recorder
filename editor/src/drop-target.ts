/**
 * Drop-target math for clip drag-reorder (plan 069).
 *
 * Plain TypeScript, no Vue, no DOM, for the reason `regions.ts` is: the
 * insertion rule and the drop must be the SAME function, and the only way to
 * prove a live indicator cannot disagree with the drop is to unit-test both
 * against one implementation.
 *
 * Every function takes already-measured rectangles. Measuring is the caller's
 * job (the DOM moves under Sortable), so these stay pure and testable.
 * `rects` must already exclude the dragged clip — the caller filters it.
 */

export interface ClipRect {
  left: number;
  width: number;
}

export interface TrackRect {
  sceneIndex: number;
  top: number;
  bottom: number;
  left: number;
}

/** Vertically-nearest-row fallback, matching the drop's 30px rule. */
export const NEAR_PX = 30;

/** How far left of a row's left edge still counts as "over that row". */
export const ROW_GRACE_PX = 40;

/**
 * Where a clip dropped at `pointerX` would be inserted: the number of clips
 * whose centre lies strictly left of the pointer. Strictly: a pointer
 * dead-centre on a clip does NOT count it, so the index lands BEFORE that
 * clip — the rule the drop has always used, preserved verbatim.
 */
export function insertionIndexAt(rects: readonly ClipRect[], pointerX: number): number {
  let n = 0;
  for (const r of rects) {
    // A rect with no width carries no position (an unmeasured or collapsed
    // element); counting it would invent a slot. Real clips are >= 36px.
    if (r.width <= 0) continue;
    if (r.left + r.width / 2 < pointerX) n++;
  }
  return n;
}

/**
 * X for the insertion rule. Anchor to the neighbouring clip's edge rather
 * than to the pointer, so the rule shows the *slot*, not the cursor. An empty
 * track has no slot to show, so it follows the pointer.
 */
export function markerX(rects: readonly ClipRect[], index: number, pointerX: number): number {
  if (rects.length === 0) return pointerX;
  if (index <= 0) return rects[0]!.left;
  if (index >= rects.length) {
    const last = rects[rects.length - 1]!;
    return last.left + last.width;
  }
  return rects[index]!.left;
}

/**
 * The scene row under a viewport point: the row containing it, else the
 * vertically-nearest row within NEAR_PX, else null. Same rule the drop uses.
 * Distance ties resolve to the first row encountered.
 */
export function trackAtPoint(tracks: readonly TrackRect[], x: number, y: number): TrackRect | null {
  let nearest: { track: TrackRect; dist: number } | null = null;
  for (const track of tracks) {
    if (y >= track.top && y <= track.bottom && x >= track.left - ROW_GRACE_PX) return track;
    // True vertical distance, clamped at 0 when the pointer's y is inside the
    // row (the x-grace is what rejected it above). The original formula went
    // negative here, which made the nearest-row comparison meaningless; the
    // clamped version picks the same row in every case, because the row whose
    // y-range contains the pointer still wins (0 beats every positive gap).
    const dist = y < track.top ? track.top - y : y > track.bottom ? y - track.bottom : 0;
    if (!nearest || dist < nearest.dist) nearest = { track, dist };
  }
  return nearest && nearest.dist <= NEAR_PX ? nearest.track : null;
}
