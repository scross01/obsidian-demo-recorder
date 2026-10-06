import { describe, it, expect } from 'vitest';
import { buildSyncMap } from '../editor/src/sync.js';
import { buildTimeline } from '../editor/src/timeline.js';
import type { Sidecar } from '../editor/src/sync.js';
import type { VideoScript } from '../src/types.js';

/**
 * Sync model tests (plan 061). The board is built from ESTIMATES; these pin
 * the mapping onto a real video and — more importantly — pin the four honest
 * states. A mapping that silently rescales estimates to fit the video would
 * make every one of these pass while the UI lies, so the drift and divergence
 * cases are asserted directly.
 */

const model = {
  id: 'demo',
  title: 'Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'Title', duration: 2 },
  scenes: [
    {
      id: 's1',
      name: 'one',
      actions: [
        { type: 'open-file', name: 'A' },
        { type: 'type', text: 'hello there', delay: 50 },
        { type: 'wait', ms: 800 },
      ],
    },
    {
      id: 's2',
      name: 'two',
      actions: [
        { type: 'click', selector: '.x' },
        { type: 'wait', ms: 400 },
      ],
      duration: 1,
    },
  ],
  endCard: { text: 'End', duration: 1 },
} as unknown as VideoScript;

const built = buildTimeline(model);

/** A real sidecar whose times deliberately differ from the board's estimates. */
const sidecar: Sidecar = {
  script: { hash: 'hash-now' },
  video: { file: 'demo.mp4', captureMs: 9000 },
  markers: [
    { kind: 'titleCard', sceneIndex: -1, actionIndex: -1, startMs: 0, endMs: 2200 },
    {
      kind: 'action',
      sceneIndex: 0,
      actionIndex: 0,
      type: 'open-file',
      startMs: 2200,
      endMs: 3100,
    },
    { kind: 'action', sceneIndex: 0, actionIndex: 1, type: 'type', startMs: 3100, endMs: 5200 },
    { kind: 'action', sceneIndex: 0, actionIndex: 2, type: 'wait', startMs: 5200, endMs: 6300 },
    { kind: 'scene', sceneIndex: 0, actionIndex: -1, startMs: 2200, endMs: 7300 },
    { kind: 'action', sceneIndex: 1, actionIndex: 0, type: 'click', startMs: 7300, endMs: 8400 },
    { kind: 'action', sceneIndex: 1, actionIndex: 1, type: 'wait', startMs: 8400, endMs: 8800 },
    { kind: 'scene', sceneIndex: 1, actionIndex: -1, startMs: 7300, endMs: 8800 },
    { kind: 'endCard', sceneIndex: -1, actionIndex: -1, startMs: 8800, endMs: 9000 },
  ],
};

const clipAt = (sceneIndex: number, actionIndex: number) => {
  const clip = built.tracks
    .flatMap((t) => t.clips)
    .find(
      (c) => c.kind === 'action' && c.sceneIndex === sceneIndex && c.actionIndex === actionIndex,
    );
  if (!clip) throw new Error(`fixture has no clip ${sceneIndex}:${actionIndex}`);
  return clip;
};

describe('Review sync model (plan 061)', () => {
  it('uses the sidecar, not the board estimate, when both exist', () => {
    const sync = buildSyncMap(built, sidecar, { videoDurationMs: 9000 });
    const typeClip = clipAt(0, 1);

    // The board's estimate for this clip is nowhere near the recorded 3100ms.
    expect(sync.seekTo(typeClip)).toBe(3100);
    expect(sync.seekTo(typeClip)).not.toBe(typeClip.startMs);
    expect(sync.isMeasured(typeClip)).toBe(true);
    expect(sync.status).toBe('exact');
  });

  it('falls back to estimates, and says so, when there is no sidecar', () => {
    const sync = buildSyncMap(built, null);
    const typeClip = clipAt(0, 1);

    expect(sync.status).toBe('estimated');
    expect(sync.seekTo(typeClip)).toBe(typeClip.startMs);
    expect(sync.isMeasured(typeClip)).toBe(false);
    expect(sync.totalMs).toBe(built.totalMs);
  });

  it('maps video time back to the action playing then', () => {
    const sync = buildSyncMap(built, sidecar, { videoDurationMs: 9000 });

    expect(sync.clipAt(2400)).toBe(clipAt(0, 0));
    expect(sync.clipAt(5000)).toBe(clipAt(0, 1));
    expect(sync.clipAt(8000)).toBe(clipAt(1, 0));
  });

  it('returns no clip inside a card or in a gap between markers', () => {
    const sync = buildSyncMap(built, sidecar, { videoDurationMs: 9000 });

    expect(sync.clipAt(1000)).toBeNull(); // title card
    expect(sync.clipAt(8950)).toBeNull(); // end card
    expect(sync.clipAt(2200)).not.toBeNull(); // the boundary is the action's
  });

  it('steps to the next and previous action boundary', () => {
    const sync = buildSyncMap(built, sidecar, { videoDurationMs: 9000 });

    expect(sync.step(1, 0)).toBe(2200);
    expect(sync.step(1, 2200)).toBe(3100);
    expect(sync.step(-1, 8400)).toBe(7300);
    // Past both ends there is nowhere to step.
    expect(sync.step(1, 8800)).toBeNull();
    expect(sync.step(-1, 0)).toBeNull();
  });

  it('reports DIVERGED when the script changed since the recording', () => {
    const sync = buildSyncMap(built, sidecar, {
      videoDurationMs: 9000,
      recordedScriptHash: 'hash-now',
      currentScriptHash: 'hash-after-an-edit',
    });

    expect(sync.status).toBe('diverged');
    // Divergence is reported, not patched: the mapping is left as recorded.
    expect(sync.seekTo(clipAt(0, 1))).toBe(3100);
  });

  it('reports DRIFT when the sidecar and the real video length disagree', () => {
    const drifted = buildSyncMap(built, sidecar, { videoDurationMs: 9500 });
    expect(drifted.status).toBe('drift');
    expect(drifted.driftMs).toBe(500);
    // The video's own length wins for the program's real length.
    expect(drifted.totalMs).toBe(9500);

    // Inside the tolerance (2 frames at 30fps is 67ms; the floor is 250ms)
    // this is not drift worth reporting.
    const ok = buildSyncMap(built, sidecar, { videoDurationMs: 9100 });
    expect(ok.status).toBe('exact');
    expect(ok.driftMs).toBe(100);
  });

  it('carries the recorder’s admitted frame loss so drift can name its cause', async () => {
    const lossy: Sidecar = {
      video: { file: 'demo.mp4', captureMs: 9000, frames: 240, fps: 30, clampLostMs: 3000 },
      markers: sidecar.markers,
    };
    const sync = buildSyncMap(built, lossy, { videoDurationMs: 6000 });

    // The video is 3s short, and the recorder says why: after a stall it
    // refused to send catch-up frames. An unexplained "off by 3000ms" is the
    // kind of number people stop reading; a named one is actionable.
    expect(sync.status).toBe('drift');
    expect(sync.driftMs).toBe(-3000);
    expect(sync.clampLostMs).toBe(3000);

    // A sidecar from before the clamp was reported reads as no explanation,
    // not as a fabricated one.
    expect(buildSyncMap(built, lossy, { videoDurationMs: 6000 }).clampLostMs).toBe(3000);
    const older: Sidecar = {
      video: { file: 'demo.mp4', captureMs: 9000 },
      markers: sidecar.markers,
    };
    expect(buildSyncMap(built, older, { videoDurationMs: 6000 }).clampLostMs).toBe(0);
  });

  it('seeks dead clips (scene gaps) to their own start, never to a card (plan 071)', () => {
    const sync = buildSyncMap(built, sidecar, { videoDurationMs: 9000 });
    const gap = built.tracks.flatMap((t) => t.clips).find((c) => c.kind === 'dead');
    expect(gap).toBeDefined();
    const deadClip = gap!;

    // The gap's time is the board's own estimate; a sidecar marker for the end
    // card must not leak into it (the old ternary matched every non-action
    // clip, so a gap click seeked the video to the end of the program).
    expect(sync.seekTo(deadClip)).toBe(deadClip.startMs);
    expect(sync.isMeasured(deadClip)).toBe(false);
  });

  it('tolerates a clip the sidecar never saw instead of throwing', () => {
    const sparse: Sidecar = {
      video: { file: 'demo.mp4', captureMs: 6300 },
      markers: [sidecar.markers![0]],
    };
    const sync = buildSyncMap(built, sparse, { videoDurationMs: 6300 });
    const orphan = clipAt(1, 1);

    expect(sync.seekTo(orphan)).toBe(orphan.startMs);
    expect(sync.isMeasured(orphan)).toBe(false);
    // An almost-empty sidecar is still a sidecar — it just measures little.
    expect(sync.status).toBe('exact');
  });
});
