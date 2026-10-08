import { describe, it, expect } from 'vitest';
import { errorClips } from '../editor/src/errors.js';
import { validateScriptModel } from '../src/editor-schema.js';

/**
 * Plan 090: the error→clip parser. The message samples below are the REAL
 * string shapes validateScriptModel emits (scene N action M prefix, 1-based);
 * if the format drifts, these tests fail before the editor's red outlines do.
 */

function modelWithBadAction(): unknown {
  return {
    id: 'demo',
    title: 'Demo',
    format: 'mp4',
    width: 1024,
    height: 640,
    fps: 30,
    scenes: [
      { id: 's1', name: 'One', actions: [{ type: 'wait', ms: 100 }] },
      {
        id: 's2',
        name: 'Two',
        actions: [
          { type: 'open-file', name: 'A' },
          { type: 'type', selector: '.x' }, // missing required text → scene 2 action 2
        ],
      },
    ],
  };
}

describe('errorClips mapping (plan 090)', () => {
  it('maps action errors to 0-based scene:action keys', () => {
    const errors = validateScriptModel(modelWithBadAction());
    expect(errors.some((e) => e.startsWith('scene 2 action 2'))).toBe(true);
    expect(errorClips(errors)).toEqual(new Set(['1:1']));
  });

  it('ignores scene-level and script-level errors (no action part)', () => {
    expect(errorClips(['scene 1: duration must be a number (seconds)'])).toEqual(new Set());
    expect(errorClips(['title must be a string'])).toEqual(new Set());
  });

  it('accumulates multiple offending clips', () => {
    const set = errorClips([
      'scene 1 action 3: "key" must be a non-empty string',
      'scene 3 action 1: missing required field "text"',
      'scene 2: duration must be a number (seconds)',
    ]);
    expect(set).toEqual(new Set(['0:2', '2:0']));
  });

  it('never maps the still-id class of errors that mention action without the scene prefix', () => {
    // Duplicate still id errors name the id but not a scene/action location.
    expect(errorClips(['duplicate still id "shot-a"'])).toEqual(new Set());
  });
});
