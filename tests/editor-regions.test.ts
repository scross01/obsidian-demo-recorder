/**
 * Measurement-lane region math (plan 063).
 *
 * Plain node environment, like `tests/timeline.test.ts`: the lane's geometry
 * lives in `editor/src/regions.ts` precisely so it can be pinned here, since
 * this repo has no component tests and anything computed inside the SFC would
 * be untested by construction.
 */
import { describe, expect, it } from 'vitest';
import {
  GAP_FLOOR_MS,
  MAX_PX_PER_SEC,
  MIN_PX_PER_SEC,
  PX_PER_SEC,
  actionMarkTooltip,
  buildRegions,
  clampZoom,
  gapLabel,
  laneSpanMs,
  px,
  tickStepSec,
  zoomFromWheel,
  type Region,
} from '../editor/src/regions.js';
import type { SidecarMarker } from '../editor/src/sync.js';

const marker = (
  kind: SidecarMarker['kind'],
  startMs: number,
  endMs: number,
  extra: Partial<SidecarMarker> = {},
): SidecarMarker => ({
  kind,
  sceneIndex: -1,
  actionIndex: -1,
  startMs,
  endMs,
  ...extra,
});

/** Title card, one scene of two actions, end card. */
function fixture(): SidecarMarker[] {
  return [
    marker('titleCard', 0, 1500),
    marker('scene', 1500, 5000, { sceneIndex: 0 }),
    marker('action', 1500, 2000, { sceneIndex: 0, actionIndex: 0, type: 'click' }),
    marker('action', 2300, 2600, { sceneIndex: 0, actionIndex: 1, type: 'type' }),
    marker('endCard', 5000, 6000),
  ];
}

const gaps = (regions: Region[]): Region[] => regions.filter((r) => r.kind === 'gap');
const ofKind = (regions: Region[], kind: Region['kind']): Region[] =>
  regions.filter((r) => r.kind === kind);

describe('buildRegions', () => {
  it('turns cards and scenes into regions in time order, labelled with the scene name', () => {
    const model = buildRegions(fixture(), { sceneName: (i) => (i === 0 ? 'Open the file' : '') });
    const top = model.regions.filter((r) => r.kind !== 'gap');

    expect(top.map((r) => r.kind)).toEqual(['card', 'scene', 'card']);
    expect(top.map((r) => r.label)).toEqual(['Title card', 'SC 1 · Open the file', 'End card']);
    expect(top.map((r) => r.startMs)).toEqual([0, 1500, 5000]);
    expect(top[1].sceneIndex).toBe(0);
    // Cards are not scenes; the interface says -1 and the lane relies on it.
    expect(top[0].sceneIndex).toBe(-1);

    // The scene ran to 5000 but its last action ended at 2600: that tail is
    // measured dead time, drawn over the scene it belongs to.
    expect(gaps(model.regions)).toEqual([
      { id: 'gap:1', kind: 'gap', label: 'gap', startMs: 2600, endMs: 5000, sceneIndex: -1 },
    ]);

    // Unsorted input must not change the result.
    const shuffled = buildRegions(fixture().reverse())
      .regions.filter((r) => r.kind !== 'gap')
      .map((r) => r.startMs);
    expect(shuffled).toEqual([0, 1500, 5000]);
  });

  it('emits a gap between two adjacent markers, sized to the real uncovered distance', () => {
    const model = buildRegions([
      marker('titleCard', 0, 1500),
      marker('scene', 3000, 5000, { sceneIndex: 0 }),
      // One action filling the scene, so the only dead time in the fixture is
      // the seam this case is about.
      marker('action', 3000, 5000, { sceneIndex: 0, actionIndex: 0, type: 'wait' }),
    ]);

    const found = gaps(model.regions);
    expect(found).toHaveLength(1);
    expect(found[0].startMs).toBe(1500);
    expect(found[0].endMs).toBe(3000);
    expect(found[0].endMs - found[0].startMs).toBe(1500);
    expect(found[0].label).toBe('gap');
  });

  it('reports leading and trailing uncovered stretches, ending at the video duration', () => {
    const model = buildRegions(fixture(), { videoDurationMs: 7000 });

    const found = gaps(model.regions);
    // Lead-in before the title card, the tail after the end card, and the
    // scene's own dead time after its last action (2600 → 5000).
    expect(found.map((g) => [g.startMs, g.endMs])).toEqual([
      [2600, 5000],
      [6000, 7000],
    ]);
    expect(model.totalMs).toBe(7000);
    // No lead-in here: the capture starts on the title card.
    expect(found.some((g) => g.startMs === 0)).toBe(false);
  });

  it(`drops a gap under ${GAP_FLOOR_MS}ms while coveredMs still counts the span`, () => {
    const seam = (ms: number): SidecarMarker[] => [
      marker('titleCard', 0, 1500),
      marker('scene', 1500 + ms, 4000, { sceneIndex: 0 }),
      marker('action', 1500 + ms, 4000, { sceneIndex: 0, actionIndex: 0, type: 'wait' }),
    ];

    const justUnder = buildRegions(seam(GAP_FLOOR_MS - 1));
    expect(gaps(justUnder.regions)).toHaveLength(0);
    // 1500ms of card + 2499ms of scene: the seam is real coverage even
    // though it is too short to be called dead time.
    expect(justUnder.coveredMs).toBe(3751);

    const justOver = buildRegions(seam(GAP_FLOOR_MS + 1));
    expect(gaps(justOver.regions)).toHaveLength(1);
    expect(gaps(justOver.regions)[0].endMs - gaps(justOver.regions)[0].startMs).toBe(251);
  });

  it('never emits a negative-width region for a hand-edited sidecar', () => {
    const model = buildRegions([
      // Scene overlapping the card that follows it, plus an action whose end
      // precedes its own start. Neither may throw or invert a box.
      marker('scene', 0, 5000, { sceneIndex: 0 }),
      marker('titleCard', 3000, 4500),
      marker('action', 4000, 3500, { sceneIndex: 0, actionIndex: 0, type: 'click' }),
    ]);

    for (const region of model.regions) expect(region.endMs).toBeGreaterThanOrEqual(region.startMs);
    for (const mark of model.actionMarks) expect(mark.durationMs).toBeGreaterThanOrEqual(0);
    // The clamped title card starts where the scene ended, not inside it.
    expect(ofKind(model.regions, 'card')[0].startMs).toBe(5000);
  });

  it('carries driftMs from the board estimate, and 0 when there is no estimate', () => {
    const withEstimate = buildRegions(fixture(), {
      estimatedStartMs: (sceneIndex, actionIndex) =>
        sceneIndex === 0 && actionIndex === 0 ? 1000 : Number.NaN,
    });

    expect(withEstimate.actionMarks).toHaveLength(2);
    expect(withEstimate.actionMarks[0]).toMatchObject({
      sceneIndex: 0,
      actionIndex: 0,
      type: 'click',
      startMs: 1500,
      durationMs: 500,
      driftMs: 500,
    });
    // No estimate for this one — reported as no drift, not as a made-up number.
    expect(withEstimate.actionMarks[1].driftMs).toBe(0);

    const none = buildRegions(fixture());
    expect(none.actionMarks.every((m) => m.driftMs === 0)).toBe(true);

    expect(actionMarkTooltip(withEstimate.actionMarks[0])).toBe(
      'click — 0:02, took 0.5s, +500ms vs estimate',
    );
  });

  it('returns empty arrays without throwing, and falls back for totalMs', () => {
    const empty = buildRegions([]);
    expect(empty.regions).toEqual([]);
    expect(empty.actionMarks).toEqual([]);
    expect(empty.coveredMs).toBe(0);
    expect(empty.totalMs).toBe(0);

    // With no markers the whole program is one gap, not nothing at all.
    const measured = buildRegions([], { videoDurationMs: 4000 });
    expect(measured.regions).toHaveLength(1);
    expect(measured.regions[0]).toMatchObject({ kind: 'gap', startMs: 0, endMs: 4000 });
    expect(measured.totalMs).toBe(4000);

    // And with markers but no video, the last marker's end is the program.
    expect(buildRegions(fixture()).totalMs).toBe(6000);
  });
});

describe('lane geometry helpers', () => {
  it('keeps a minimum visible width and reports gaps in seconds', () => {
    const hair: Region = {
      id: 'gap:1',
      kind: 'gap',
      label: 'gap',
      startMs: 100,
      endMs: 110,
      sceneIndex: -1,
    };
    expect(px(hair.endMs - hair.startMs)).toBeLessThan(2); // the SFC floors this at 2px
    expect(px(2000)).toBe(212);
    expect(gapLabel(hair)).toBe('gap 0.0s');
    expect(gapLabel({ ...hair, endMs: 2300 })).toBe('gap 2.2s');
  });

  it('widens the axis past the video when the sidecar outruns the encoded file', () => {
    // The shape a real run has: markers measured to 6000ms of wall clock, an
    // 8600ms file, and a last card hanging off the end of the ruler.
    const inside = buildRegions(fixture(), { videoDurationMs: 8600 });
    expect(inside.totalMs).toBe(8600);
    expect(laneSpanMs(inside)).toBe(8600);

    const overrunning = buildRegions(fixture(), { videoDurationMs: 1000 });
    expect(overrunning.totalMs).toBe(1000);
    expect(laneSpanMs(overrunning)).toBe(6000);

    // No regions at all: the axis is just the program length.
    expect(laneSpanMs(buildRegions([]))).toBe(0);
  });
});

describe('board zoom (plan 072)', () => {
  it('keeps the default tick step at 1 s so the 106 px/s board renders exactly as before', () => {
    expect(tickStepSec(PX_PER_SEC)).toBe(1);
    expect(tickStepSec(MAX_PX_PER_SEC)).toBe(1); // 424 px/s: labels never collide
    expect(tickStepSec(MIN_PX_PER_SEC)).toBe(2); // 26.5 px/s: 2 s labels
    expect(tickStepSec(20)).toBe(5); // below the floor entirely: 5 s labels
  });

  it('clamps zoom requests into the declared bounds', () => {
    expect(clampZoom(PX_PER_SEC)).toBe(PX_PER_SEC);
    expect(clampZoom(1)).toBe(MIN_PX_PER_SEC);
    expect(clampZoom(9999)).toBe(MAX_PX_PER_SEC);
  });

  it('converts wheel motion to multiplicative zoom — up is in, down is out', () => {
    expect(zoomFromWheel(PX_PER_SEC, -100)).toBeGreaterThan(PX_PER_SEC);
    expect(zoomFromWheel(PX_PER_SEC, 100)).toBeLessThan(PX_PER_SEC);
  });

  it('clamps the wheel result at the bounds instead of overflowing them', () => {
    expect(zoomFromWheel(MAX_PX_PER_SEC, -1000)).toBe(MAX_PX_PER_SEC);
    expect(zoomFromWheel(MIN_PX_PER_SEC, 1000)).toBe(MIN_PX_PER_SEC);
  });

  it('normalizes Firefox line-mode wheel deltas to pixels', () => {
    expect(zoomFromWheel(PX_PER_SEC, 3, 1)).toBe(zoomFromWheel(PX_PER_SEC, 48));
  });

  it('scales px() by the explicit zoom, and keeps the base scale as the default', () => {
    expect(px(2000, 53)).toBe(106);
    expect(px(2000)).toBe(212); // 2 s at the default 106 px/s, unchanged
  });
});
