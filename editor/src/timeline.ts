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
  glyph: string;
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
  clips: Clip[];
}

/** Split an ACTION_SUMMARY line into its leading glyph and the rest. */
function splitSummary(action: Action): { glyph: string; label: string } {
  const summary = formatActionSummary(action);
  const match = summary.match(/^(\S+)\s+(.*)$/);
  if (!match) return { glyph: '▸', label: summary };
  return { glyph: match[1], label: match[2] };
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
      glyph: '🎬',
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

  const overlayClips: Clip[] = [];
  let scenesEnd = scenesStart;

  model.scenes.forEach((scene, sceneIndex) => {
    const clips: Clip[] = [];
    let t = scenesStart;
    scene.actions.forEach((action, actionIndex) => {
      const durationMs = estimateActionMs(action);
      if (action.type === 'overlay-show') {
        overlayClips.push({
          id: `overlay:${sceneIndex}:${actionIndex}`,
          startMs: t,
          durationMs: (action.duration ?? 2000) * 1,
          glyph: '🏷',
          label: `key-overlay — ${action.text}`,
          kind: 'overlay',
          hatched: false,
          sceneIndex,
          actionIndex,
          action,
        });
      }
      const { glyph, label } = splitSummary(action);
      const isWaitish = action.type === 'wait' || action.type === 'wait-for';
      clips.push({
        id: `a:${sceneIndex}:${actionIndex}`,
        startMs: t,
        durationMs,
        glyph,
        label,
        kind: 'action',
        hatched: isWaitish,
        sceneIndex,
        actionIndex,
        action,
      });
      t += durationMs;
    });

    // Dead time: the scene's own hold + the post-scene delay — hatched.
    const deadMs = (scene.duration ?? 0) * 1000 + 1000;
    if (deadMs > 0) {
      clips.push({
        id: `dead:${sceneIndex}`,
        startMs: t,
        durationMs: deadMs,
        glyph: '💤',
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
      clips,
    });
    scenesStart = t;
    scenesEnd = t;
  });

  if (overlayClips.length > 0) {
    tracks.push({
      id: 'overlays',
      name: 'Overlays',
      sub: 'keyboard annotation',
      clips: overlayClips,
    });
  }

  if (titleClips.length > 0 || (model.endCard?.duration ?? 0) > 0) {
    if (model.endCard && (model.endCard.duration ?? 0) > 0) {
      titleClips.push({
        id: 'card:end',
        startMs: scenesEnd,
        durationMs: (model.endCard.duration ?? 0) * 1000,
        glyph: '🎬',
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
