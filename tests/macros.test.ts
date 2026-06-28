import { describe, it, expect } from 'vitest';
import { defineScript, macros } from '../src/index.js';

describe('macros', () => {
  it('expands a macro function into actions', () => {
    const typeTask = (text: string) => [
      { type: 'type' as const, text: `TODO ${text}`, delay: 30 },
      { type: 'press' as const, key: 'Enter' as const },
    ];
    const actions = macros(typeTask, 'Buy groceries');
    expect(actions).toHaveLength(2);
    expect(actions[0]).toEqual({ type: 'type', text: 'TODO Buy groceries', delay: 30 });
    expect(actions[1]).toEqual({ type: 'press', key: 'Enter' });
  });

  it('expands with multiple args', () => {
    const repeatClick = (sel: string, times: number) =>
      Array.from({ length: times }, () => ({ type: 'click' as const, selector: sel }));
    const actions = macros(repeatClick, '.btn', 3);
    expect(actions).toHaveLength(3);
    expect(actions[0]).toEqual({ type: 'click', selector: '.btn' });
  });

  it('supports zero-arg macros', () => {
    const openEditor = () => [{ type: 'focus-editor' as const }];
    const actions = macros(openEditor);
    expect(actions).toHaveLength(1);
    expect(actions[0]).toEqual({ type: 'focus-editor' });
  });

  it('macros field in defineScript stores functions', () => {
    const typeTask = (text: string) => [
      { type: 'type' as const, text: `TODO ${text}`, delay: 30 },
    ];
    const script = defineScript({
      id: 'test', title: 'Test', format: 'mp4',
      width: 1024, height: 640, fps: 30,
      macros: { typeTask },
      scenes: [{ id: 's1', name: 'S1', actions: [] }],
    });
    expect(script.macros).toBeDefined();
    expect(typeof (script.macros as any).typeTask).toBe('function');
  });

  it('macros helper is exported from package', () => {
    expect(macros).toBeDefined();
    expect(typeof macros).toBe('function');
  });

  it('macros helper works with inline functions for spread', () => {
    const typeTask = (text: string) => [
      { type: 'type' as const, text: `TODO ${text}`, delay: 30 },
    ];
    const actions = [
      ...macros(typeTask, 'Buy groceries'),
      ...macros(typeTask, 'Write report'),
    ];
    expect(actions).toHaveLength(2);
    expect(actions[0].text).toBe('TODO Buy groceries');
    expect(actions[1].text).toBe('TODO Write report');
  });
});
