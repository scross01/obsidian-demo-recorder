/**
 * Video ↔ script sync model (plan 061).
 *
 * The board positions every clip with ESTIMATED durations (`estimateActionMs`
 * — a click is assumed 400ms), while the video plays what actually happened.
 * This module owns the mapping between the two, and it is deliberately plain
 * TypeScript with no Vue and no DOM: the mapping is where the honesty lives,
 * so it has to be unit-testable under node vitest the way `timeline.ts` is.
 *
 * The rule the whole feature rests on: a real `timeline.json` (written by
 * `record`) wins, and estimates are a labelled fallback. We never silently
 * rescale an estimate to fit the video — if the two disagree, that is reported,
 * not patched (Invariant 6).
 */
import type { BuiltTimeline, Clip } from './timeline';

export interface SidecarMarker {
  kind: 'titleCard' | 'endCard' | 'scene' | 'action';
  sceneIndex: number;
  actionIndex: number;
  type?: string;
  startMs: number;
  endMs: number;
}

export interface Sidecar {
  odrVersion?: string;
  generatedAt?: string;
  script?: { id?: string; file?: string; hash?: string };
  video?: {
    file?: string;
    /** The wall-clock window the capture covered — the interval the frames
     *  were written to cover, NOT the last marker's end. */
    captureMs?: number;
    /** Frames written to the encoder. The video's length is frames × 1/fps. */
    frames?: number;
    fps?: number;
    /** Time the recorder's catch-up clamp refused to send as frames. It is
     *  time the wall clock charged for and the video does not contain. */
    clampLostMs?: number;
  };
  markers?: SidecarMarker[];
}

/**
 * exact     — a sidecar drove the mapping
 * estimated — no sidecar; the board's estimates are being mapped on
 * drift     — the sidecar's captureMs and the video's real duration disagree
 * diverged  — the script changed since the recording
 */
export type SyncStatus = 'exact' | 'estimated' | 'drift' | 'diverged';

export interface SyncMap {
  status: SyncStatus;
  /** Measured gap between the sidecar's captureMs and the video's duration. */
  driftMs: number;
  /**
   * How much of that gap the recorder's catch-up clamp is known to explain
   * (frames it refused to send because a stall was too long to catch up on).
   * 0 for any sidecar written before the clamp was reported.
   */
  clampLostMs: number;
  /** The program's real length — the video's own duration when known. */
  totalMs: number;
  /** True when a sidecar supplied this clip's time rather than an estimate. */
  isMeasured(clip: Clip): boolean;
  /** clip → the video time to seek to, or null when it has no marker. */
  seekTo(clip: Clip): number | null;
  /** video time → the action clip playing then (null inside a card or a gap). */
  clipAt(ms: number): Clip | null;
  /** next/previous action boundary relative to `ms`; null past either end. */
  step(dir: 1 | -1, ms: number): number | null;
}

export interface SyncOptions {
  /** The <video> element's measured duration, once metadata has loaded. */
  videoDurationMs?: number;
  /** Script hash recorded by the run that produced this sidecar. */
  recordedScriptHash?: string;
  /** sha256 of the script file as it is on disk right now. */
  currentScriptHash?: string;
  /** Frames per second, for the drift tolerance (2 frames is nothing). */
  fps?: number;
}

const key = (sceneIndex: number, actionIndex: number): string => `${sceneIndex}:${actionIndex}`;

export function buildSyncMap(
  built: BuiltTimeline,
  sidecar: Sidecar | null,
  opts: SyncOptions = {},
): SyncMap {
  const markers = (sidecar?.markers ?? []).slice().sort((a, b) => a.startMs - b.startMs);
  const byAction = new Map<string, SidecarMarker>();
  const cardStarts: SidecarMarker[] = [];
  for (const m of markers) {
    if (m.kind === 'action') byAction.set(key(m.sceneIndex, m.actionIndex), m);
    else if (m.kind === 'titleCard' || m.kind === 'endCard') cardStarts.push(m);
  }
  const actions = markers.filter((m) => m.kind === 'action');
  const actionClips = built.tracks.flatMap((t) => t.clips).filter((c) => c.kind === 'action');

  const diverged =
    !!sidecar &&
    !!opts.recordedScriptHash &&
    !!opts.currentScriptHash &&
    opts.recordedScriptHash !== opts.currentScriptHash;

  const videoDurationMs = opts.videoDurationMs;
  const captureMs = sidecar?.video?.captureMs;
  const clampLostMs = sidecar?.video?.clampLostMs ?? 0;
  const tolerance = Math.max((2 * 1000) / (opts.fps ?? 30), 250);
  const driftMs =
    typeof videoDurationMs === 'number' && typeof captureMs === 'number'
      ? Math.round(videoDurationMs - captureMs)
      : 0;
  const drifted =
    typeof videoDurationMs === 'number' &&
    typeof captureMs === 'number' &&
    Math.abs(driftMs) > tolerance;

  const status: SyncStatus = diverged
    ? 'diverged'
    : !sidecar || markers.length === 0
      ? 'estimated'
      : drifted
        ? 'drift'
        : 'exact';

  const markerFor = (clip: Clip): SidecarMarker | undefined => {
    if (clip.kind === 'action') return byAction.get(key(clip.sceneIndex, clip.actionIndex));
    if (clip.kind === 'card')
      return cardStarts.find(
        (m) => m.kind === (clip.id === 'card:title' ? 'titleCard' : 'endCard'),
      );
    // Plan 071: dead (and overlay) clips have no marker — the ternary this
    // replaces used to hand EVERY non-action clip the end card's start, so a
    // gap click seeked the video to the end of the program.
    return undefined;
  };

  const inCard = (ms: number): boolean => cardStarts.some((m) => ms >= m.startMs && ms < m.endMs);

  return {
    status,
    driftMs,
    clampLostMs,
    totalMs:
      typeof videoDurationMs === 'number'
        ? Math.round(videoDurationMs)
        : (sidecar?.video?.captureMs ?? built.totalMs),

    isMeasured: (clip) => markerFor(clip) !== undefined,

    seekTo(clip) {
      const marker = markerFor(clip);
      // No marker (an old recording, or a clip the sidecar never saw) falls
      // back to the board's own estimate rather than refusing to seek.
      return marker ? marker.startMs : clip.startMs;
    },

    clipAt(ms) {
      if (markers.length === 0 || inCard(ms)) return null;
      // Last marker wins ties: markers are sorted, and a scene span contains
      // its actions, so the tightest containing span is the action.
      let found: Clip | null = null;
      let best = Infinity;
      for (const m of actions) {
        if (ms < m.startMs || ms >= m.endMs) continue;
        const width = m.endMs - m.startMs;
        if (width <= best) {
          const clip = actionClips.find(
            (c) => c.sceneIndex === m.sceneIndex && c.actionIndex === m.actionIndex,
          );
          if (clip) {
            best = width;
            found = clip;
          }
        }
      }
      return found;
    },

    step(dir, ms) {
      if (actions.length === 0) return null;
      const starts = actions.map((a) => a.startMs).sort((a, b) => a - b);
      if (dir === 1) {
        const next = starts.find((s) => s > ms + 1);
        return next === undefined ? null : next;
      }
      const earlier = starts.filter((s) => s < ms - 1);
      return earlier.length === 0 ? null : earlier[earlier.length - 1];
    },
  };
}
