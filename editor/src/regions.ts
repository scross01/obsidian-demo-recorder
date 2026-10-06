/**
 * Measurement-lane region math (plan 063).
 *
 * The board draws ESTIMATED durations; the video happened. This module turns
 * 061's recorded markers (`timeline.json`) into the regions the lane draws —
 * cards, scenes, and the measured dead time between them — so the two clocks
 * sit side by side instead of one silently replacing the other.
 *
 * Plain TypeScript, no Vue, no DOM, for the same reason `sync.ts` is: the
 * mapping is where the honesty lives, so it has to be unit-testable under
 * node vitest (`tests/editor-regions.test.ts`). Anything that computes
 * geometry belongs here, not in the SFC.
 *
 * ONE DEVIATION from the plan's wording, deliberate and load-bearing: the
 * plan says to "walk the sorted markers and emit a gap for every uncovered
 * stretch between consecutive markers". Taken literally that walk includes
 * ACTION markers, which the recorder nests INSIDE their scene marker — so
 * every scene would clamp to a zero-width span and the whole strip would
 * collapse. Two rules instead:
 *
 *   1. The top-level partition is cards + scenes, clamped so spans never
 *      overlap (a hand-edited sidecar must not produce a negative width).
 *   2. Inside a scene, the stretches no action covers are gaps too — that is
 *      the scene's tail dead time, the thing this lane exists to show.
 *
 * The spacing BETWEEN two actions is NOT drawn: every action carries a
 * trailing `actionDelay`, so those are everywhere and are already visible in
 * the inspector. Hatching them would bury the lead-in, the tail and the
 * scene dead time, which are the actual findings.
 */
import type { SidecarMarker } from './sync';

export interface Region {
  id: string;
  /** card | scene | gap — a gap is measured dead time nothing was scripted for. */
  kind: 'card' | 'scene' | 'gap';
  label: string;
  startMs: number;
  endMs: number;
  sceneIndex: number; // -1 for cards and gaps
}

export interface ActionMark {
  sceneIndex: number;
  actionIndex: number;
  type: string;
  /** Where the action really began in the video. */
  startMs: number;
  durationMs: number;
  /** Real start minus the board's estimate — positive means it ran late. */
  driftMs: number;
}

export interface RegionModel {
  regions: Region[];
  actionMarks: ActionMark[];
  /** Total ms covered by card + scene markers, gaps excluded. */
  coveredMs: number;
  /** The program's real length: video duration when known, else the last mark. */
  totalMs: number;
}

export interface RegionOptions {
  videoDurationMs?: number;
  /** The board's estimated start per "scene:action", for the drift delta. */
  estimatedStartMs?: (sceneIndex: number, actionIndex: number) => number;
  /** The scene's name, so a scene region can be labelled with it. */
  sceneName?: (sceneIndex: number) => string;
}

/** px per second — the board's default zoom. Lives here so the lane and the
 *  rows cannot disagree about the scale (they are drawn on one axis). */
export const PX_PER_SEC = 106;

/** Zoom bounds: 0.25×–4× of the default. Wide enough to see a 60 s program
 *  on one screen (0.25×) and to retime a 400 ms clip precisely (4×). */
export const MIN_PX_PER_SEC = 26.5;
export const MAX_PX_PER_SEC = 424;

/** Clamp a px-per-second value into the zoom bounds. */
export function clampZoom(pxPerSec: number): number {
  return Math.min(MAX_PX_PER_SEC, Math.max(MIN_PX_PER_SEC, pxPerSec));
}

/** Wheel/pinch → next zoom. Multiplicative and continuous so trackpad pinch
 *  (many small ctrlKey wheel events) feels smooth; one mouse notch
 *  (deltaY ±100) steps ~16%. `deltaMode === 1` (Firefox lines) is normalized
 *  to pixels. Inverted: scrolling up zooms in. */
export function zoomFromWheel(current: number, deltaY: number, deltaMode = 0): number {
  const dy = deltaMode === 1 ? deltaY * 16 : deltaY;
  return clampZoom(current * Math.exp(-dy * 0.0015));
}

/** Ruler labels: the smallest step (seconds) whose labels cannot overlap —
 *  a label is ~22 px wide at the ruler's 10 px mono, so require ≥ 48 px. */
export function tickStepSec(pxPerSec: number): number {
  for (const step of [1, 2, 5, 10, 15, 30, 60]) {
    if (step * pxPerSec >= 48) return step;
  }
  return 60;
}

/** Uncovered stretches shorter than this are encoder seams, not dead time. */
export const GAP_FLOOR_MS = 250;

/** Beyond this the action's real start is far enough from its estimate to
 *  be worth amber on the tick lane. */
export const DRIFT_TICK_MS = 250;

/** Program-axis pixels for a millisecond offset, at `pxPerSec` (default keeps
 *  every existing caller at the base scale). */
export function px(ms: number, pxPerSec: number = PX_PER_SEC): number {
  return (ms / 1000) * pxPerSec;
}

/**
 * The axis length the board needs so the whole lane fits: the program's real
 * length, or the last region drawn if the recording's markers outrun it.
 * That happens whenever the sidecar's captureMs exceeds the encoded file's
 * duration — the encoder's tail, routinely a few hundred milliseconds — and
 * the last card would otherwise hang off the end of the ruler.
 */
export function laneSpanMs(model: RegionModel): number {
  const lastEnd = model.regions.reduce((max, r) => Math.max(max, r.endMs), 0);
  return Math.max(model.totalMs, lastEnd);
}

/** The tick's hover readout. A real tooltip, no custom chrome. */
export function actionMarkTooltip(mark: ActionMark): string {
  const sign = mark.driftMs >= 0 ? '+' : '';
  return (
    `${mark.type} — ${fmtTimecode(mark.startMs)}, ` +
    `took ${(mark.durationMs / 1000).toFixed(1)}s, ` +
    `${sign}${Math.round(mark.driftMs)}ms vs estimate`
  );
}

/** `m:ss`, matching the board's `timecode` closely enough for a tooltip. */
function fmtTimecode(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function buildRegions(
  markers: readonly SidecarMarker[],
  opts: RegionOptions = {},
): RegionModel {
  const sorted = markers.slice().sort((a, b) => a.startMs - b.startMs);
  const lastEnd = sorted.reduce((max, m) => Math.max(max, m.endMs), 0);
  const totalMs = Math.max(0, Math.round(opts.videoDurationMs ?? lastEnd));

  const cards = sorted.filter((m) => m.kind === 'titleCard' || m.kind === 'endCard');
  const scenes = sorted.filter((m) => m.kind === 'scene');
  const actions = sorted.filter((m) => m.kind === 'action');

  // Top level: cards and scenes tile the program. Walked with a clamp so an
  // overlapping pair never yields a negative-width box.
  const gaps: Region[] = [];
  const top: Region[] = [];
  let cursor = 0;
  let coveredMs = 0;
  for (const m of [...cards, ...scenes].sort((a, b) => a.startMs - b.startMs)) {
    const startMs = Math.max(m.startMs, cursor);
    const endMs = Math.max(m.endMs, startMs);
    cursor = endMs;
    coveredMs += endMs - startMs;
    const isScene = m.kind === 'scene';
    top.push({
      id: isScene ? `scene:${m.sceneIndex}` : `card:${m.kind}`,
      kind: isScene ? 'scene' : 'card',
      label: regionLabel(m, opts),
      startMs,
      endMs,
      sceneIndex: isScene ? m.sceneIndex : -1,
    });
  }

  const pushGap = (startMs: number, endMs: number): void => {
    if (endMs - startMs < GAP_FLOOR_MS) return;
    gaps.push({
      id: `gap:${gaps.length + 1}`,
      kind: 'gap',
      label: 'gap',
      startMs,
      endMs,
      sceneIndex: -1,
    });
  };

  // Dead time around the top level: before the first card, between two
  // top-level spans, and after the last one (encoder tail, most often).
  if (top.length > 0) {
    pushGap(0, top[0].startMs);
    for (let i = 1; i < top.length; i++) pushGap(top[i - 1].endMs, top[i].startMs);
    pushGap(top[top.length - 1].endMs, totalMs);
  } else {
    pushGap(0, totalMs);
  }

  // Dead time INSIDE each scene: the hold after its last action, and a scene
  // with no actions at all. See the module header for why the spacing between
  // two actions is left alone.
  for (const scene of top.filter((r) => r.kind === 'scene')) {
    const own = actions.filter((m) => m.sceneIndex === scene.sceneIndex);
    if (own.length === 0) {
      pushGap(scene.startMs, scene.endMs);
      continue;
    }
    const first = Math.max(scene.startMs, own[0].startMs);
    const last = Math.min(scene.endMs, own[own.length - 1].endMs);
    pushGap(scene.startMs, first);
    pushGap(last, scene.endMs);
  }

  // Scenes first at an identical start, so a gap's hatching paints over the
  // scene it is dead time inside of.
  const regions = [...top, ...gaps].sort((a, b) =>
    a.startMs === b.startMs ? rank(a) - rank(b) : a.startMs - b.startMs,
  );

  const actionMarks: ActionMark[] = actions.map((m) => ({
    sceneIndex: m.sceneIndex,
    actionIndex: m.actionIndex,
    type: m.type ?? 'action',
    startMs: m.startMs,
    durationMs: Math.max(0, m.endMs - m.startMs),
    driftMs: driftFor(m, opts),
  }));

  return { regions, actionMarks, coveredMs, totalMs };
}

/**
 * Real start minus the board's estimate. An estimate that is unavailable (no
 * callback, or a clip the board does not have) is reported as 0 drift rather
 * than as a fabricated number — `NaN` is how a caller says "unknown".
 */
function driftFor(m: SidecarMarker, opts: RegionOptions): number {
  const estimated = opts.estimatedStartMs?.(m.sceneIndex, m.actionIndex);
  if (estimated === undefined || !Number.isFinite(estimated)) return 0;
  return Math.round(m.startMs - estimated);
}

/** `gap 1.3s` — the lane's dead-time readout, mono in the UI. */
export function gapLabel(region: Region): string {
  return `gap ${(Math.max(0, region.endMs - region.startMs) / 1000).toFixed(1)}s`;
}

function rank(r: Region): number {
  return r.kind === 'gap' ? 1 : 0;
}

function regionLabel(m: SidecarMarker, opts: RegionOptions): string {
  if (m.kind === 'titleCard') return 'Title card';
  if (m.kind === 'endCard') return 'End card';
  const name = opts.sceneName?.(m.sceneIndex)?.trim();
  return name ? `SC ${m.sceneIndex + 1} · ${name}` : `SC ${m.sceneIndex + 1}`;
}
