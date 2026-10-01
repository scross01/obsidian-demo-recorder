import type { Action, Scene, VideoScript } from './types.js';

/**
 * Per-action duration ESTIMATES for the editor's duration-proportional clip
 * widths (plan 034, Design decision 4). These are heuristic — exactness is
 * NOT a gate; the goal is that a wait clip is visibly wider than a click
 * clip and the timeline's proportions look plausible. The baseline cost of
 * every action is the uniform post-action delay (default 300 ms — the same
 * constant `record` applies); per-type costs layer the waits the runner
 * actually performs on top of it.
 */

export interface DurationEstimateOptions {
  /** Post-action delay in ms (record's default: 300). */
  actionDelay?: number;
  /** Per-keystroke typing delay in ms when the action doesn't set one (runner default: 50). */
  typeDelay?: number;
}

const CLICK_PIPELINE_COST_MS = 400; // 200 pre-click settle + 200 click-highlight hold
const HOVER_COST_MS = 150;
const MOUSE_MOVE_COST_MS = 300; // default natural-path glide duration
const OPEN_FILE_COST_MS = 500; // post-open settle in openFile()
const COMMAND_COST_MS = 300; // post-command settle in runCommand()

/**
 * Estimated wall-clock cost of one action in ms, INCLUDING the trailing
 * action delay. Estimates only — do not use for scheduling.
 */
export function estimateActionMs(action: Action, opts: DurationEstimateOptions = {}): number {
  const delay = opts.actionDelay ?? 300;
  const typeDelay = opts.typeDelay ?? 50;

  switch (action.type) {
    case 'wait':
      return action.ms + delay;
    case 'type':
      return action.text.length * (action.delay ?? typeDelay) + delay;
    case 'type-in-file':
      return (
        OPEN_FILE_COST_MS + 300 + 100 + action.text.length * (action.delay ?? typeDelay) + delay
      );
    case 'press':
      return (action.repeat ?? 1) * 50 + delay;
    case 'click':
    case 'right-click':
    case 'dblclick':
      return CLICK_PIPELINE_COST_MS + delay;
    case 'hover':
      return HOVER_COST_MS + delay;
    case 'mouse-move':
    case 'move-cursor-to':
      return (action.duration ?? MOUSE_MOVE_COST_MS) + delay;
    case 'mouse-click':
      return (action.duration ?? MOUSE_MOVE_COST_MS) + HOVER_COST_MS + 200 + delay;
    case 'wait-for':
      // Unknowable until it resolves; estimate as if instant.
      return delay;
    case 'transition':
      return (action.duration ?? 0) * 1000 + delay;
    case 'overlay-show':
      return (action.duration ?? 2000) + delay;
    case 'command':
      return COMMAND_COST_MS + delay;
    case 'open-file':
    case 'open-and-focus':
      return OPEN_FILE_COST_MS + delay;
    case 'screenshot':
    case 'evaluate':
    case 'fill':
    case 'select':
    case 'scroll':
    case 'scroll-to':
    case 'drag':
      return delay;
    default:
      // Zero-cost annotation toggles and everything without a specific cost.
      return delay;
  }
}

/**
 * Estimated cost of one scene in ms: actions + the scene's own hold
 * (`scene.duration` s) + the post-scene delay (default 1000 ms).
 */
export function estimateSceneMs(scene: Scene, opts: DurationEstimateOptions = {}): number {
  const sceneDelay = 1000;
  const actions = scene.actions.reduce((sum, a) => sum + estimateActionMs(a, opts), 0);
  return actions + (scene.duration ?? 0) * 1000 + sceneDelay;
}

/**
 * Estimated total runtime of a script in ms, including title/end cards.
 * Mirrors record.ts's computeStats intent but via the per-action estimates.
 */
export function estimateScriptMs(script: VideoScript, opts: DurationEstimateOptions = {}): number {
  const scenes = script.scenes.reduce((sum, s) => sum + estimateSceneMs(s, opts), 0);
  const cards = (script.titleCard?.duration ?? 0) * 1000 + (script.endCard?.duration ?? 0) * 1000;
  return scenes + cards;
}
