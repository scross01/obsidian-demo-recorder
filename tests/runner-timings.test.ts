import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Scene } from '../src/types.js';

/**
 * Measured action timings (plan 061). These are the spans record.ts writes into
 * `timeline.json` — the reason the editor's Review mode can map the board's
 * ESTIMATED clip durations onto real video time instead of guessing.
 *
 * The page mock is the one from tests/runner-actions.test.ts: waits resolve
 * instantly, so the assertions are about ORDERING and CONTAINMENT rather than
 * wall-clock magnitudes — which is also why a mocked clock would buy nothing
 * here (real `await` loops do not advance fake timers reliably).
 */

function mockPage() {
  const node = {
    click: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(null),
    scrollIntoViewIfNeeded: vi.fn().mockResolvedValue(undefined),
    fill: vi.fn().mockResolvedValue(undefined),
    selectOption: vi.fn().mockResolvedValue(undefined),
    dragTo: vi.fn().mockResolvedValue(undefined),
    isVisible: vi.fn().mockResolvedValue(true),
    boundingBox: vi.fn().mockResolvedValue(null),
    waitFor: vi.fn().mockResolvedValue(undefined),
  };
  return {
    evaluate: vi.fn().mockResolvedValue(null),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    keyboard: { type: vi.fn(), press: vi.fn() },
    mouse: { click: vi.fn(), move: vi.fn(), down: vi.fn(), up: vi.fn() },
    locator: vi.fn().mockReturnValue({
      first: vi.fn().mockReturnValue(node),
      evaluate: vi.fn().mockResolvedValue(null),
      dragTo: vi.fn().mockResolvedValue(undefined),
      filter: vi.fn().mockReturnValue({ first: vi.fn().mockReturnValue(node) }),
    }),
    waitForSelector: vi.fn().mockResolvedValue(null),
    waitForFunction: vi.fn().mockResolvedValue(null),
    screenshot: vi.fn().mockResolvedValue(undefined),
    viewportSize: vi.fn().mockReturnValue({ width: 1280, height: 720 }),
    context: vi.fn().mockReturnValue({
      newCDPSession: vi.fn().mockResolvedValue({ send: vi.fn().mockResolvedValue(undefined) }),
    }),
  };
}

const scene = (name: string, types: string[]): Scene =>
  ({
    id: `s-${name}`,
    name,
    actions: types.map((type) => (type === 'wait' ? { type: 'wait', ms: 500 } : { type })),
  }) as unknown as Scene;

describe('SceneRunner measured timings (plan 061)', () => {
  let page: any;
  let runner: any;

  beforeEach(async () => {
    page = mockPage();
    const { SceneRunner } = await import('../src/runner.js');
    runner = new SceneRunner(page, { showOverlays: false, actionDelay: 300 });
  });

  it('measures spans relative to the declared capture start (video t=0)', async () => {
    // Stand in for a run that had been capturing for a second already.
    runner.markCaptureStart(Date.now() - 1000);

    await runner.runScene(scene('one', ['wait', 'open-file', 'wait']));

    const actions = runner.timings.filter((t: any) => t.kind === 'action');
    expect(actions).toHaveLength(3);
    // Every span starts at or after the mark — a timing measured from runner
    // construction time would be far larger and mean nothing.
    expect(actions[0].startMs).toBeGreaterThanOrEqual(1000);
    expect(actions.every((a: any) => a.startMs >= 1000)).toBe(true);
    // ...and ascending, with every span non-degenerate.
    for (let i = 1; i < actions.length; i++) {
      expect(actions[i].startMs).toBeGreaterThanOrEqual(actions[i - 1].startMs);
    }
    expect(actions.every((a: any) => a.endMs >= a.startMs)).toBe(true);
  });

  it('keeps the trailing actionDelay inside the action span', async () => {
    // Real recorded time, so it must not become a hole between markers: the
    // next action starts exactly where this one ended.
    await runner.runScene(scene('two', ['wait', 'wait', 'wait']));

    const actions = runner.timings.filter((t: any) => t.kind === 'action');
    for (let i = 1; i < actions.length; i++) {
      expect(actions[i].startMs).toBe(actions[i - 1].endMs);
    }
    // The scene span closes last and contains every action.
    const sceneSpan = runner.timings.find((t: any) => t.kind === 'scene');
    expect(sceneSpan.endMs).toBeGreaterThanOrEqual(actions[2].endMs);
  });

  it('numbers scenes from its own cursor and actions by position', async () => {
    await runner.runScene(scene('a', ['wait', 'open-file']));
    await runner.runScene(scene('b', ['wait']));
    await runner.runScene(scene('c', ['wait', 'wait', 'wait']));

    const actions = runner.timings.filter((t: any) => t.kind === 'action');
    expect(actions.map((a: any) => [a.sceneIndex, a.actionIndex])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 0],
      [2, 1],
      [2, 2],
    ]);
    expect(actions.map((a: any) => a.type)).toEqual([
      'wait',
      'open-file',
      'wait',
      'wait',
      'wait',
      'wait',
    ]);
  });

  it('emits one scene span per scene, carrying the whole scene', async () => {
    await runner.runScene(scene('a', ['wait']));
    await runner.runScene(scene('b', ['wait', 'wait']));

    const scenes = runner.timings.filter((t: any) => t.kind === 'scene');
    expect(scenes).toHaveLength(2);
    expect(scenes.map((s: any) => [s.sceneIndex, s.actionIndex])).toEqual([
      [0, -1],
      [1, -1],
    ]);
    // Each scene span starts no later than the first action it contains.
    const actions = runner.timings.filter((t: any) => t.kind === 'action');
    expect(scenes[0].startMs).toBeLessThanOrEqual(actions[0].startMs);
    expect(scenes[1].startMs).toBeLessThanOrEqual(actions[1].startMs);
  });

  it('REGRESSION: runScene without an index keeps the screenshot label stable', async () => {
    // Passing the scene index into runScene would rename every still in every
    // run (`scene-01-s1` vs `scene-s1`) and change every manifest entry. The
    // scene index for timings comes from the runner's own cursor instead.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-timings-'));
    const { SceneRunner } = await import('../src/runner.js');
    const shots = new SceneRunner(page, {
      showOverlays: false,
      screenshots: true,
      outputDir: tmpDir,
    });
    try {
      await shots.runScene({ id: 's1', name: 'one', actions: [{ type: 'wait', ms: 500 }] } as any);
      expect(shots.captures.map((c: any) => c.name)).toEqual(['scene-s1']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
