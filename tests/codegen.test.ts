import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { generateScriptSource, CodegenError } from '../src/codegen.js';
import { loadScript } from '../src/commands/load-script.js';
import { canonicalJson } from '../src/editor-schema.js';
import type { VideoScript } from '../src/types.js';

/**
 * Codegen tests (plan 035 Step 2/3): golden exact-source assertions for the
 * minimal, every-field-kind, and unknown-keys corpus scripts; a round-trip
 * corpus (loadScript → model → generateScriptSource → loadScript must be
 * canonical-JSON identical); re-save idempotence (untouched re-save is
 * byte-identical — a gate); and the prettier formatting bar.
 *
 * loadScript spawns a real tsx subprocess per call — these tests are the slow
 * part of the suite by design (the round-trip guarantee is the write path).
 */

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'editor');
const CORPUS = [
  'minimal',
  'every-field-kind',
  'unknown-keys',
  'empty-containers',
  'cards-and-setup',
  'screenshot-stills',
];

function load(name: string): VideoScript {
  return loadScript(path.join(FIXTURES, `${name}.ts`)) as VideoScript;
}

async function writeAndLoad(source: string): Promise<VideoScript> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-codegen-'));
  const file = path.join(dir, 'generated.ts');
  fs.writeFileSync(file, source);
  try {
    return loadScript(file) as VideoScript;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('codegen (plan 035)', () => {
  it('minimal script → exact golden source', async () => {
    expect(await generateScriptSource(load('minimal'))).toBe(
      `import { defineScript } from 'obsidian-demo-recorder';
export default defineScript({
  id: 'minimal',
  title: 'Minimal',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'Scene one', actions: [{ type: 'wait', ms: 500 }] }],
});
`,
    );
  });

  it('every-field-kind script → exact golden source', async () => {
    expect(await generateScriptSource(load('every-field-kind'))).toBe(
      `import { defineScript } from 'obsidian-demo-recorder';
export default defineScript({
  id: 'every-field-kind',
  title: 'Every Field Kind',
  format: 'gif',
  width: 800,
  height: 600,
  fps: 24,
  scenes: [
    {
      id: 'kinds',
      name: 'Every kind',
      actions: [
        { type: 'type', text: 'hello world', selector: '.cm-content', delay: 40 },
        { type: 'press', key: 'mod+s', repeat: 2 },
        {
          type: 'click',
          selector: '.nav-file',
          text: 'Note',
          scope: '.workspace',
          description: 'open',
          offset: { x: 3, y: -4 },
        },
        { type: 'mouse-click', x: 10, y: 20, button: 'right', movement: 'natural', duration: 450 },
        {
          type: 'mouse-move',
          x: 1,
          y: 2,
          selector: '.pane',
          steps: 12,
          movement: 'linear',
          duration: 250,
        },
        { type: 'move-cursor-to', selector: '.status-bar', offset: { x: -1, y: 0 }, duration: 200 },
        { type: 'scroll', selector: '.markdown-preview', direction: 'down', amount: 400 },
        { type: 'drag', from: '.a', to: { x: 10, y: -20 }, steps: 25 },
        { type: 'transition', style: 'dissolve', duration: 0.5 },
        { type: 'toggle-view', mode: 'preview' },
        { type: 'focus-sidebar', side: 'right' },
        {
          type: 'screenshot',
          name: 'shot',
          id: 'shot-one',
          padding: { top: 4, bottom: 8, left: 2, right: 6 },
          format: 'jpeg',
          quality: 80,
        },
        { type: 'wait-for', selector: '.cm-editor', timeout: 5000 },
        { type: 'evaluate', fn: 'return 1 + 1;', description: 'sanity' },
      ],
      narration: 'exercises string, text, number, boolean, select, selector, raw',
      duration: 2.5,
      backgroundColor: '#1c1c22',
    },
  ],
});
`,
    );
  });

  it('unknown keys are preserved verbatim, in place, as plain properties', async () => {
    expect(await generateScriptSource(load('unknown-keys'))).toBe(
      `import { defineScript } from 'obsidian-demo-recorder';
export default defineScript({
  id: 'unknown-keys',
  title: 'Unknown Keys',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [
    {
      id: 's1',
      name: 'One',
      actions: [
        { type: 'wait', ms: 250 },
        { type: 'press', key: 'Enter', legacyHint: 'insert' },
      ],
      planningNotes: 'keep this',
    },
  ],
  customMeta: { editedBy: 'hand', version: 3 },
});
`,
    );
  });

  it('round-trip corpus: load → generate → load is canonical-JSON identical', async () => {
    for (const name of CORPUS) {
      const model = load(name);
      const source = await generateScriptSource(model);
      const reloaded = await writeAndLoad(source);
      expect(canonicalJson(reloaded), `${name} round-trips`).toBe(canonicalJson(model));
    }
  }, 60_000);

  it('untouched re-save is byte-identical (idempotence gate)', async () => {
    for (const name of CORPUS) {
      const model = load(name);
      const first = await generateScriptSource(model);
      const reloaded = await writeAndLoad(first);
      const second = await generateScriptSource(reloaded);
      expect(second, `${name} re-save is byte-identical`).toBe(first);
    }
  }, 60_000);

  it('output is prettier-clean (re-formatting is a no-op)', async () => {
    const prettier = await import('prettier');
    for (const name of CORPUS) {
      const source = await generateScriptSource(load(name));
      const reformatted = await prettier.format(source, {
        parser: 'typescript',
        semi: true,
        singleQuote: true,
        trailingComma: 'all',
        printWidth: 100,
        tabWidth: 2,
        endOfLine: 'lf',
      });
      expect(source, `${name} is prettier-clean`).toBe(reformatted);
    }
  }, 30_000);

  it('negative numbers survive the round trip (prefix unary minus)', async () => {
    const model = load('empty-containers');
    const source = await generateScriptSource(model);
    expect(source).toContain('x: -10, y: -20');
    const reloaded = await writeAndLoad(source);
    const actions = reloaded.scenes.flatMap(
      (s) => s.actions as Array<{ type: string; x: number; y: number }>,
    );
    const action = actions.find((a) => a.type === 'mouse-click')!;
    expect(action.x).toBe(-10);
    expect(action.y).toBe(-20);
  }, 30_000);

  // Plan 101: a styled overlay-show survives generate → load with its
  // `style` key in ACTION_FIELDS declaration order (no codegen logic change).
  it('styled overlay-show round-trips through generate → load', async () => {
    const model = load('minimal');
    model.scenes[0].actions.push({
      type: 'overlay-show',
      text: 'Just type TODO',
      duration: 2500,
      style: { fontSize: 28, color: '#ffffff', background: '#7c3aed' },
    });
    const source = await generateScriptSource(model);
    expect(source).toContain('fontSize: 28');
    const reloaded = await writeAndLoad(source);
    expect(canonicalJson(reloaded)).toBe(canonicalJson(model));
  }, 30_000);

  it('rejects a macro model and non-finite numbers with plain errors', async () => {
    await expect(
      generateScriptSource({
        ...(load('minimal') as object),
        macros: { twice: () => [] },
      } as unknown as VideoScript),
    ).rejects.toThrow(/macros/);

    const badNumber = load('minimal');
    (badNumber.scenes[0].actions[0] as { ms: number }).ms = Number.NaN;
    await expect(generateScriptSource(badNumber)).rejects.toThrow(CodegenError);

    const badType = { ...load('minimal'), scenes: 'nope' } as unknown as VideoScript;
    await expect(generateScriptSource(badType)).rejects.toThrow(/scenes/);
  });
});
