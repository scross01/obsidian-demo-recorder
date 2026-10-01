import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeScript } from '../src/analyze-script.js';

const wrap = (body: string): string =>
  `import { defineScript } from 'obsidian-demo-recorder';\n\nexport default defineScript({\n  id: 'demo',\n  title: 'Demo',\n  format: 'mp4',\n  width: 1024,\n  height: 640,\n  fps: 30,\n${body}\n});\n`;

describe('analyzeScript (plan 034, Design decision 3)', () => {
  it('pure-data script → not lossy', () => {
    const source = wrap(`  scenes: [
    {
      id: 's1',
      name: 'Scene one',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'type', text: 'Hello', delay: 50 },
        { type: 'mouse-click', x: 10, y: -20 },
      ],
    },
  ],`);
    expect(analyzeScript(source)).toEqual({ lossy: false });
  });

  it('plain export default object literal → not lossy', () => {
    const source = `export default { id: 'x', title: 'X', format: 'mp4', width: 1, height: 1, fps: 30, scenes: [] };\n`;
    expect(analyzeScript(source)).toEqual({ lossy: false });
  });

  it('nulls, booleans, arrays and nested objects → not lossy', () => {
    const source = wrap(`  titleCard: { text: 'Hi', duration: 2, subtitle: null },
  stills: { mode: 'only', scale: 2 },
  setup: { vault: { files: [{ path: 'a.md', content: '# A' }] } },
  scenes: [],`);
    expect(analyzeScript(source)).toEqual({ lossy: false });
  });

  it('macro helper function in an action → lossy with the right line', () => {
    // the `makeActions(3)` call sits on line 7 (1-based)
    const source =
      `import { defineScript } from 'obsidian-demo-recorder';\n` +
      `\n` +
      `export default defineScript({\n` +
      `  id: 'demo',\n` +
      `  format: 'mp4',\n` +
      `  scenes: [\n` +
      `    { id: 's1', name: 'S', actions: makeActions(3) },\n` +
      `  ],\n` +
      `});\n`;
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('function call');
    expect(result.line).toBe(7);
  });

  it('identifier reference → lossy', () => {
    const source = wrap(`  title: someVariable,`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('someVariable');
  });

  it('template literal → lossy', () => {
    const source = wrap(`  title: \`Hello \${1 + 1}\`,`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('template literal');
  });

  it('spread → lossy', () => {
    const source = wrap(`  ...extraProps,`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('spread');
  });

  it('spread element in an array → lossy', () => {
    const source = wrap(`  scenes: [...baseScenes],`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
  });

  it('arrow function → lossy', () => {
    const source = wrap(`  macros: { twice: (n: number) => [{ type: 'wait', ms: n * 2 }] },`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('macros');
  });

  it('macros: present with pure data → still lossy (explicit marker)', () => {
    const source = wrap(`  macros: {},`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('macros');
  });

  it('computed property name → lossy', () => {
    const source = wrap(`  ['computed' + 'Key']: 1,`);
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
  });

  it('no default export object → lossy with reason', () => {
    const source = `export const thing = { id: 'x' };\n`;
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.reason).toContain('defineScript');
  });

  it('shorthand property → lossy (identifier reference)', () => {
    const source = `const title = 'X';\nexport default { title };\n`;
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
  });

  it('reports the FIRST offending span (line numbers are 1-based)', () => {
    const source =
      `export default defineScript({\n` + // line 1
      `  id: 'x',\n` + // line 2
      `  scenes: [],\n` + // line 3
      `  setup: build(),\n` + // line 4 ← first offense
      `});\n`;
    const result = analyzeScript(source);
    expect(result.lossy).toBe(true);
    expect(result.line).toBe(4);
  });

  it('real example file: examples/hello-world.ts → not lossy', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'hello-world.ts'),
      'utf8',
    );
    expect(analyzeScript(source).lossy).toBe(false);
  });

  it('real example file: examples/macros-demo.ts → lossy', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'macros-demo.ts'),
      'utf8',
    );
    expect(analyzeScript(source).lossy).toBe(true);
  });
});
