import { describe, it, expect } from 'vitest';
import { defineScript, type VideoScript } from '../src/index.js';

describe('defineScript', () => {
  it('returns script unchanged with titleCard/endCard', () => {
    const script = defineScript({
      id: 'test',
      title: 'Test',
      format: 'mp4',
      width: 1024,
      height: 640,
      fps: 30,
      titleCard: { text: 'Title', subtitle: 'Sub', duration: 3 },
      endCard: { text: 'End', duration: 2 },
      scenes: [{ id: 's1', name: 'Scene 1', actions: [{ type: 'wait', ms: 100 }] }],
    });
    expect(script.id).toBe('test');
    expect(script.titleCard?.text).toBe('Title');
    expect(script.endCard?.duration).toBe(2);
  });

  it('titleCard and endCard are optional', () => {
    // Annotated so the returned type is VideoScript (defineScript returns its
    // input type T; the un-annotated literal has no titleCard/endCard keys).
    const input: VideoScript = {
      id: 'no-cards',
      title: 'No Cards',
      format: 'mp4',
      width: 1024,
      height: 640,
      fps: 30,
      scenes: [{ id: 's1', name: 'Scene', actions: [] }],
    };
    const script = defineScript(input);
    expect(script.titleCard).toBeUndefined();
    expect(script.endCard).toBeUndefined();
  });

  it('accepts all 30 action types', () => {
    const actions = [
      { type: 'wait' as const, ms: 100 },
      { type: 'type' as const, text: 'hello' },
      { type: 'press' as const, key: 'Enter' },
      { type: 'click' as const, selector: '.btn' },
      { type: 'right-click' as const, selector: '.btn' },
      { type: 'dblclick' as const, selector: '.btn' },
      { type: 'hover' as const, selector: '.btn' },
      { type: 'mouse-move' as const, x: 100, y: 200 },
      { type: 'mouse-click' as const, x: 100, y: 200 },
      { type: 'fill' as const, selector: 'input', text: 'value' },
      { type: 'select' as const, selector: 'select', value: 'opt1' },
      { type: 'drag' as const, from: '.a', to: '.b' },
      { type: 'wait-for' as const, selector: '.loaded' },
      { type: 'evaluate' as const, fn: '() => 1' },
      { type: 'command' as const, id: 'app:reload' },
      { type: 'open-file' as const, name: 'Note' },
      { type: 'focus-editor' as const },
      { type: 'scroll' as const, selector: '.el', direction: 'down' as const },
      { type: 'scroll-to' as const, selector: '.el' },
      { type: 'overlay-show' as const, text: 'Ctrl+S' },
      { type: 'overlay-hide' as const },
      { type: 'cursor-hide' as const },
      { type: 'cursor-show' as const },
      { type: 'screenshot' as const, name: 'step1' },
      { type: 'transition' as const, style: 'fade' as const, duration: 1 },
      { type: 'open-command-palette' as const },
      { type: 'open-switcher' as const },
      { type: 'toggle-view' as const },
      { type: 'focus-sidebar' as const, side: 'right' as const },
      { type: 'open-panel' as const, panel: 'backlink' },
    ];
    const script = defineScript({
      id: 'test',
      title: 'Test',
      format: 'mp4',
      width: 1024,
      height: 640,
      fps: 30,
      scenes: [{ id: 's1', name: 'Scene 1', actions }],
    });
    expect(script.scenes[0].actions).toHaveLength(30);
  });
});
