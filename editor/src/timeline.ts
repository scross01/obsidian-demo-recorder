/**
 * Timeline model builder (plan 034): turns the loaded script into cutting-room
 * tracks — scenes are tracks, actions are duration-proportional clips, waits
 * and dead time hatch, cards live on the Titles track, overlay-show actions
 * collect onto one annotation track. Durations come from the ESTIMATES in
 * src/action-duration.ts (estimates are fine for v1 — exactness is not a gate).
 */
import { estimateActionMs } from '../../src/action-duration.js';
import { formatActionSummary } from '../../src/action-summary.js';
import type { Action, VideoScript } from '../../src/types.js';

export interface Clip {
  id: string;
  startMs: number;
  durationMs: number;
  label: string;
  kind: 'card' | 'action' | 'dead' | 'overlay';
  hatched: boolean;
  sceneIndex: number;
  actionIndex: number;
  action: Action | null;
}

export interface Track {
  id: string;
  name: string;
  sub: string;
  /** Absolute-time origin of this row's content, in ms. The board runs on ONE
   *  program axis (plan 067): the view positions clips at their absolute
   *  startMs, and this value names where the row's window begins (shown in
   *  the header). The Titles row starts at 0. */
  startMs: number;
  clips: Clip[];
}

/** Strip the ACTION_SUMMARY line's leading glyph — clip labels carry text only;
 *  the timeline draws its own Lucide icons from the action type (action-icons.ts). */
function summaryLabel(action: Action): string {
  const summary = formatActionSummary(action);
  const match = summary.match(/^\S+\s+(.*)$/);
  return match ? match[1] : summary;
}

export interface BuiltTimeline {
  tracks: Track[];
  totalMs: number;
  /** Absolute end of the scene block (start of the end card), in ms. */
  scenesEndMs: number;
}

export function buildTimeline(model: VideoScript): BuiltTimeline {
  const tracks: Track[] = [];
  const titleMs = (model.titleCard?.duration ?? 0) * 1000;
  let scenesStart = 0;
  let cursor = 0;

  // Titles track first (title card), end card appended after the scene block.
  const titleClips: Clip[] = [];
  if (model.titleCard && (model.titleCard.duration ?? 0) > 0) {
    titleClips.push({
      id: 'card:title',
      startMs: 0,
      durationMs: titleMs,
      label: `Title card — "${model.titleCard.text}"`,
      kind: 'card',
      hatched: false,
      sceneIndex: -1,
      actionIndex: -1,
      action: null,
    });
    cursor = titleMs;
    scenesStart = titleMs;
  }

  let scenesEnd = scenesStart;

  model.scenes.forEach((scene, sceneIndex) => {
    const clips: Clip[] = [];
    const trackStartMs = scenesStart;
    let t = scenesStart;
    scene.actions.forEach((action, actionIndex) => {
      const durationMs = estimateActionMs(action);
      const isWaitish = action.type === 'wait' || action.type === 'wait-for';
      if (action.type === 'overlay-show') {
        // Plan 045: overlays render inside their scene row — one clip per
        // overlay-show, at the same start/clock position any action clip
        // would take (estimateActionMs drives the row's clock for every
        // action, so removing the old overlays track leaves totalMs byte-
        // identical).
        clips.push({
          id: `overlay:${sceneIndex}:${actionIndex}`,
          startMs: t,
          durationMs,
          label: `key-overlay — ${action.text}`,
          kind: 'overlay',
          hatched: false,
          sceneIndex,
          actionIndex,
          action,
        });
      } else {
        clips.push({
          id: `a:${sceneIndex}:${actionIndex}`,
          startMs: t,
          durationMs,
          label: summaryLabel(action),
          kind: 'action',
          hatched: isWaitish,
          sceneIndex,
          actionIndex,
          action,
        });
      }
      t += durationMs;
    });

    // Dead time: the scene's own hold + the post-scene delay — hatched.
    const deadMs = (scene.duration ?? 0) * 1000 + 1000;
    if (deadMs > 0) {
      clips.push({
        id: `dead:${sceneIndex}`,
        startMs: t,
        durationMs: deadMs,
        label: scene.duration ? `hold ${scene.duration}s + gap` : 'scene gap',
        kind: 'dead',
        hatched: true,
        sceneIndex,
        actionIndex: -1,
        action: null,
      });
      t += deadMs;
    }

    const sceneSeconds = ((t - scenesStart) / 1000).toFixed(1);
    tracks.push({
      id: `scene:${sceneIndex}`,
      name: `SC ${sceneIndex + 1} · ${scene.name}`,
      sub: `${sceneSeconds}s · ${scene.actions.length} actions`,
      startMs: trackStartMs,
      clips,
    });
    scenesStart = t;
    scenesEnd = t;
  });

  if (titleClips.length > 0 || (model.endCard?.duration ?? 0) > 0) {
    if (model.endCard && (model.endCard.duration ?? 0) > 0) {
      titleClips.push({
        id: 'card:end',
        startMs: scenesEnd,
        durationMs: (model.endCard.duration ?? 0) * 1000,
        label: `End card — "${model.endCard.text}"`,
        kind: 'card',
        hatched: false,
        sceneIndex: -1,
        actionIndex: -1,
        action: null,
      });
    }
    const cardsSeconds = (titleClips.reduce((sum, c) => sum + c.durationMs, 0) / 1000).toFixed(1);
    tracks.unshift({
      id: 'cards',
      name: 'Titles',
      sub: `card · ${cardsSeconds}s`,
      startMs: 0,
      clips: titleClips,
    });
    cursor = Math.max(cursor, scenesEnd + (model.endCard?.duration ?? 0) * 1000);
  } else {
    cursor = scenesEnd;
  }

  return { tracks, totalMs: cursor, scenesEndMs: scenesEnd };
}

/** mm:ss.d timecode, the mock's machine-number format (00:02.3). */
export function timecode(ms: number): string {
  const totalSeconds = Math.max(0, ms) / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${seconds.toFixed(1).padStart(4, '0')}`;
}

/** seconds label like the header's TOTAL 8.4s */
export function secondsLabel(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}
