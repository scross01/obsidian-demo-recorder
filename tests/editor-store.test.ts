import { describe, it, expect } from 'vitest';
import { EditorStore, defaultScene, RETIME_TARGETS } from '../editor/src/store.js';
import { canonicalJson, validateScriptModel } from '../src/editor-schema.js';
import type { VideoScript } from '../src/types.js';

/**
 * Editor store tests (plan 035 Step 6): the store is plain TypeScript, so
 * these run under node vitest with no DOM. Every mutation goes through a
 * store operation — the tests pin the expected models after move/insert/
 * delete and the duplicate-id suffixing rules.
 */

function baseModel(): VideoScript {
  return {
    id: 'demo',
    title: 'Demo',
    format: 'mp4',
    width: 1024,
    height: 640,
    fps: 30,
    scenes: [
      {
        id: 's1',
        name: 'One',
        actions: [
          { type: 'wait', ms: 100 },
          { type: 'press', key: 'Enter' },
        ],
      },
      { id: 's2', name: 'Two', actions: [{ type: 'open-file', name: 'A' }] },
    ],
  };
}

const store = () => new EditorStore(baseModel());

describe('editor store (plan 035)', () => {
  it('patchAction sets and deletes keys (undefined deletes)', () => {
    const s = store();
    s.patchAction(0, 0, { ms: 250 });
    expect(s.action(0, 0)).toEqual({ type: 'wait', ms: 250 });
    s.patchAction(0, 1, { key: 'Escape', repeat: undefined });
    expect(s.action(0, 1)).toEqual({ type: 'press', key: 'Escape' });
    s.patchAction(0, 1, { repeat: 3 });
    expect(s.action(0, 1)).toEqual({ type: 'press', key: 'Escape', repeat: 3 });
    expect(s.version).toBe(3);
  });

  it('insertAction / deleteAction splice at the right index', () => {
    const s = store();
    s.insertAction(1, 0, { type: 'wait', ms: 5 });
    expect(s.scene(1).actions[0]).toEqual({ type: 'wait', ms: 5 });
    expect(s.scene(1).actions).toHaveLength(2);
    s.deleteAction(1, 0);
    expect(s.scene(1).actions[0]).toEqual({ type: 'open-file', name: 'A' });
  });

  it('moveAction reorders within a track (down shifts the splice)', () => {
    const s = store();
    s.moveAction({ sceneIndex: 0, actionIndex: 0 }, { sceneIndex: 0, actionIndex: 1 });
    expect(s.scene(0).actions.map((a) => a.type)).toEqual(['press', 'wait']);
    // No-op move leaves the model untouched.
    const before = canonicalJson(s.model);
    s.moveAction({ sceneIndex: 0, actionIndex: 0 }, { sceneIndex: 0, actionIndex: 0 });
    expect(canonicalJson(s.model)).toBe(before);
  });

  it('moveAction across tracks adjusts BOTH scenes', () => {
    const s = store();
    s.moveAction({ sceneIndex: 0, actionIndex: 0 }, { sceneIndex: 1, actionIndex: 0 });
    expect(s.scene(0).actions.map((a) => a.type)).toEqual(['press']);
    expect(s.scene(1).actions[0]).toEqual({ type: 'wait', ms: 100 });
    expect(s.scene(1).actions).toHaveLength(2);
  });

  it('moveAction clamps an out-of-range target to the end of the target scene', () => {
    const s = store();
    s.moveAction({ sceneIndex: 0, actionIndex: 1 }, { sceneIndex: 1, actionIndex: 99 });
    expect(s.scene(1).actions).toHaveLength(2);
    expect(s.scene(1).actions[1]).toEqual({ type: 'press', key: 'Enter' });
  });

  it('duplicateAction deep-clones and screenshots get unique kebab -copy ids', () => {
    const s = store();
    s.insertAction(0, 0, { type: 'screenshot', name: 'shot', id: 'shot-one' });
    const copyIndex = s.duplicateAction(0, 0);
    expect(copyIndex).toBe(1);
    const copy = s.action(0, 1) as { id?: string };
    expect(copy.id).toBe('shot-one-copy');
    // Duplicating the copy suffixes again — ids stay unique.
    s.duplicateAction(0, 1);
    expect((s.action(0, 2) as { id?: string }).id).toBe('shot-one-copy-copy');
    const errors = validateScriptModel(s.model);
    expect(errors).toEqual([]);
  });

  it('duplicate id suffixing skips ids that collide or break the kebab rule', () => {
    const s = store();
    s.insertAction(0, 0, { type: 'screenshot', name: 'a', id: 'dup' });
    s.insertAction(0, 1, { type: 'screenshot', name: 'b', id: 'dup-copy' });
    s.insertAction(0, 2, { type: 'screenshot', name: 'c', id: 'dup-copy-2' });
    s.duplicateAction(0, 0);
    // The copy inserts right after the original (index 1).
    expect((s.action(0, 1) as { id?: string }).id).toBe('dup-copy-3');
  });

  it('scene operations: insert / move / reorder / delete', () => {
    const s = store();
    s.insertScene(2, defaultScene(s.model.scenes));
    expect(s.scene(2).id).toBe('scene-3');
    s.moveScene(0, 1);
    expect(s.model.scenes.map((sc) => sc.id)).toEqual(['s2', 's1', 'scene-3']);
    s.moveScene(1, 2);
    expect(s.model.scenes.map((sc) => sc.id)).toEqual(['s2', 'scene-3', 's1']);
    s.reorderScenes([1, 0, 2]);
    expect(s.model.scenes.map((sc) => sc.id)).toEqual(['scene-3', 's2', 's1']);
    // Identity permutation is a no-op.
    const before = canonicalJson(s.model);
    s.reorderScenes([0, 1, 2]);
    expect(canonicalJson(s.model)).toBe(before);
    s.deleteScene(0);
    expect(s.model.scenes).toHaveLength(2);
  });

  it('defaultScene generates unique ids even after collisions', () => {
    const scenes = [
      { id: 'scene-1', name: 'A', actions: [] },
      { id: 'scene-2', name: 'B', actions: [] },
    ];
    expect(defaultScene(scenes).id).toBe('scene-3');
    scenes.push({ id: 'scene-3', name: 'C', actions: [] });
    expect(defaultScene(scenes).id).toBe('scene-4');
  });

  it('patchMeta handles dotted keys (cards, stills) and deletes on undefined', () => {
    const s = store();
    s.patchMeta({ 'titleCard.text': 'Hello', stills: { mode: 'only', scale: 2 } });
    expect(s.model.titleCard?.text).toBe('Hello');
    expect(s.model.stills).toEqual({ mode: 'only', scale: 2 });
    s.patchMeta({ stills: undefined });
    expect(s.model.stills).toBeUndefined();
    s.patchMeta({ 'titleCard.text': undefined });
    expect(s.model.titleCard).toEqual({});
  });

  it('setup editing: patch, vault files add/edit/remove', () => {
    const s = store();
    s.patchSetup({ hideRibbon: true });
    expect(s.model.setup?.hideRibbon).toBe(true);
    s.addVaultFile();
    s.patchVaultFile(0, { path: 'A.md', content: '# A' });
    expect(s.vaultFiles()).toEqual([{ path: 'A.md', content: '# A' }]);
    s.addVaultFile();
    s.patchVaultFile(1, { path: 'B.md' });
    s.removeVaultFile(0);
    expect(s.vaultFiles()).toEqual([{ path: 'B.md', content: '' }]);
  });

  it('unknown keys are detected and block save until accepted', () => {
    const s = store();
    (s.model as unknown as Record<string, unknown>).customMeta = { a: 1 };
    (s.scene(0).actions[0] as unknown as Record<string, unknown>).legacyHint = 'x';
    expect(s.unknownKeysAt({ kind: 'meta' }).map((k) => k.key)).toEqual(['customMeta']);
    expect(
      s.unknownKeysAt({ kind: 'action', sceneIndex: 0, actionIndex: 0 }).map((k) => k.key),
    ).toEqual(['legacyHint']);
    expect(s.unknownKeysAt({ kind: 'action', sceneIndex: 0, actionIndex: 1 })).toEqual([]);
    expect(s.allUnacceptedUnknownKeys()).toHaveLength(2);
    s.acceptUnknownAt({ kind: 'meta' });
    expect(s.allUnacceptedUnknownKeys()).toEqual(['legacyHint']);
    s.acceptUnknownAt({ kind: 'action', sceneIndex: 0, actionIndex: 0 });
    expect(s.allUnacceptedUnknownKeys()).toEqual([]);
    // Removing an unknown key clears it from the drawer.
    s.patchMeta({ customMeta: undefined });
    expect(s.unknownKeysAt({ kind: 'meta' })).toEqual([]);
  });

  it('retime targets: the time-bearing field per action type, unit-aware', () => {
    const s = store();
    expect(s.retimeTarget({ kind: 'action', sceneIndex: 0, actionIndex: 0 })).toEqual({
      scope: 'action',
      sceneIndex: 0,
      actionIndex: 0,
      field: 'ms',
      unit: 'ms',
    });
    // press has NO retime target — the map has no entry.
    expect(s.retimeTarget({ kind: 'action', sceneIndex: 0, actionIndex: 1 })).toBeNull();
    expect(s.retimeTarget({ kind: 'meta' })).toBeNull();
    expect(RETIME_TARGETS.transition).toEqual({ field: 'duration', unit: 's' });
  });

  it('retiming writes the same store operations as the inspector', () => {
    const s = store();
    const target = s.retimeTarget({ kind: 'action', sceneIndex: 0, actionIndex: 0 })!;
    const action = s.action(0, 0) as unknown as Record<string, number>;
    const snapped = Math.round((action[target.field] + 500) / 1000) * 1000;
    s.patchAction(0, 0, { [target.field]: snapped });
    expect((s.action(0, 0) as { ms: number }).ms).toBe(1000);
  });

  it('mutations keep the model valid for the server validator', () => {
    const s = store();
    s.insertAction(0, 0, { type: 'screenshot', name: 'x', id: 'a-shot' });
    s.moveAction({ sceneIndex: 0, actionIndex: 2 }, { sceneIndex: 1, actionIndex: 0 });
    s.duplicateAction(1, 0);
    expect(validateScriptModel(s.model)).toEqual([]);
  });
});

describe('card add/remove (plan 073)', () => {
  it('addCard writes usable defaults through the same patchMeta path as the inspector', () => {
    const s = store();
    const v0 = s.version;
    s.addCard('titleCard');
    expect(s.model.titleCard).toEqual({ text: 'Title', duration: 2 });
    expect(s.version).toBe(v0 + 1);
  });

  it('addCard is a no-op when the card already exists', () => {
    const s = store();
    s.addCard('titleCard');
    const v = s.version;
    const before = JSON.stringify(s.model.titleCard);
    s.addCard('titleCard');
    expect(s.version).toBe(v);
    expect(JSON.stringify(s.model.titleCard)).toBe(before);
  });

  it('addCard does not disturb the other card kind', () => {
    const s = store();
    s.addCard('endCard');
    const v = s.version;
    s.addCard('endCard'); // existing → no-op
    s.addCard('titleCard'); // absent → added
    expect(s.model.titleCard).toEqual({ text: 'Title', duration: 2 });
    expect(s.model.endCard).toEqual({ text: 'The End', duration: 2 });
    expect(s.version).toBe(v + 1);
  });

  it('removeCard clears the card wholesale and is a no-op when absent', () => {
    const s = store();
    s.addCard('titleCard');
    s.removeCard('titleCard');
    expect(s.model.titleCard).toBeUndefined();

    const v = s.version;
    s.removeCard('endCard'); // already absent
    expect(s.version).toBe(v);
  });
});

describe('core plugins (plan 078)', () => {
  it('corePluginEntries sorts ids and defaults falsy values to false', () => {
    const s = store();
    s.model.corePlugins = { graph: false, backlinks: true, audio: 0 as unknown as boolean };
    expect(s.corePluginEntries()).toEqual([
      { id: 'audio', enabled: false },
      { id: 'backlinks', enabled: true },
      { id: 'graph', enabled: false },
    ]);
  });

  it('corePluginEntries is empty when no map exists', () => {
    expect(store().corePluginEntries()).toEqual([]);
  });

  it('patchCorePlugin creates the map lazily and flips existing keys', () => {
    const s = store();
    s.patchCorePlugin('backlinks', true);
    expect(s.model.corePlugins).toEqual({ backlinks: true });
    s.patchCorePlugin('graph', false);
    s.patchCorePlugin('backlinks', false);
    expect(s.model.corePlugins).toEqual({ backlinks: false, graph: false });
    expect(validateScriptModel(s.model)).toEqual([]);
  });

  it('removeCorePlugin deletes the key and the whole map when the last entry goes', () => {
    const s = store();
    s.patchCorePlugin('backlinks', true);
    s.patchCorePlugin('graph', false);
    s.removeCorePlugin('graph');
    expect(s.model.corePlugins).toEqual({ backlinks: true });
    s.removeCorePlugin('backlinks');
    expect(s.model.corePlugins).toBeUndefined(); // wholesale deletion: Save stays byte-stable
  });

  it('removeCorePlugin on an absent map or absent id is a no-op (version unchanged)', () => {
    const s = store();
    const v0 = s.version;
    s.removeCorePlugin('backlinks');
    expect(s.version).toBe(v0);
    s.patchCorePlugin('graph', true);
    const v1 = s.version;
    s.removeCorePlugin('backlinks'); // id not in map
    expect(s.version).toBe(v1);
    expect(s.model.corePlugins).toEqual({ graph: true });
  });

  it('add/remove round-trips through validateScriptModel', () => {
    const s = store();
    s.patchCorePlugin('backlinks', true);
    s.patchCorePlugin('graph', false);
    expect(validateScriptModel(s.model)).toEqual([]);
    s.removeCorePlugin('graph');
    s.removeCorePlugin('backlinks');
    expect(s.model.corePlugins).toBeUndefined();
    expect(validateScriptModel(s.model)).toEqual([]);
    expect(canonicalJson(s.model)).toBe(canonicalJson(baseModel()));
  });
});

describe('themes (plan 087)', () => {
  it('themeEntries is empty when setup.themes is absent', () => {
    expect(store().themeEntries()).toEqual([]);
  });

  it('addThemeEntry appends strings and folder entries; configuredThemeNames flattens both', () => {
    const s = store();
    s.addThemeEntry('community-theme');
    s.addThemeEntry({ name: 'local-skin', sourceDir: '/tmp/skin' });
    expect(s.model.setup?.themes).toEqual([
      'community-theme',
      { name: 'local-skin', sourceDir: '/tmp/skin' },
    ]);
    expect(s.configuredThemeNames()).toEqual(['community-theme', 'local-skin']);
    expect(validateScriptModel(s.model)).toEqual([]);
  });

  it('plan 096: configuredPluginNames mixes strings and object ids; empty when absent', () => {
    const s = store();
    expect(s.configuredPluginNames()).toEqual([]); // setup.plugins absent
    s.patchSetup({
      plugins: ['dataview', { id: 'obsidian-charts', sourceDir: './build', enabled: false }],
    });
    expect(s.configuredPluginNames()).toEqual(['dataview', 'obsidian-charts']);
    expect(validateScriptModel(s.model)).toEqual([]);
  });

  // ── plan 097: setup.plugins block mirrors the themes block ──────────────
  it('plan 097: add/patch/remove plugin entries incl. string→object promotion', () => {
    const s = store();
    s.addPluginEntry('dataview');
    s.addPluginEntry({ id: 'local-plugin', sourceDir: './build' });
    expect(s.pluginEntries()).toEqual(['dataview', { id: 'local-plugin', sourceDir: './build' }]);
    expect(validateScriptModel(s.model)).toEqual([]);

    // Patching enabled on a string promotes it to { id, enabled } (D4).
    s.patchPluginEntry(0, { enabled: false });
    expect(s.pluginEntries()[0]).toEqual({ id: 'dataview', enabled: false });
    // Patching without enabled leaves strings alone.
    s.addPluginEntry('templater');
    const v = s.version;
    s.patchPluginEntry(2, { sourceDir: './x' });
    expect(s.version).toBe(v); // no-op, no bump
    expect(s.pluginEntries()[2]).toBe('templater');

    // Object patch round-trip; undefined deletes keys.
    s.patchPluginEntry(1, { enabled: true });
    expect(s.pluginEntries()[1]).toEqual({
      id: 'local-plugin',
      sourceDir: './build',
      enabled: true,
    });
    s.patchPluginEntry(1, { sourceDir: undefined });
    expect(s.pluginEntries()[1]).toEqual({ id: 'local-plugin', enabled: true });

    // Remove all → setup pruned (byte-stable).
    s.removePluginEntry(2);
    s.removePluginEntry(1);
    s.removePluginEntry(0);
    expect(s.model.setup).toBeUndefined();
    expect(validateScriptModel(s.model)).toEqual([]);
  });

  it('plan 097: patchSetupSetting theme writes, clears, and prunes byte-stably', () => {
    const s = store();
    s.patchSetupSetting('theme', 'Minimal');
    expect((s.model.setup as Record<string, unknown>).settings).toEqual({ theme: 'Minimal' });
    expect(validateScriptModel(s.model)).toEqual([]);

    s.patchSetupSetting('theme', undefined); // delete + prune empty settings/setup
    expect(s.model.setup).toBeUndefined(); // byte-stable: no `setup: {}` litter

    // '' behaves like undefined (the select's empty option).
    s.patchSetupSetting('theme', 'Obsidian');
    s.patchSetupSetting('theme', '');
    expect(s.model.setup).toBeUndefined();

    // Other setup keys survive the prune.
    s.patchSetup({ themes: ['Minimal'] });
    s.patchSetupSetting('theme', 'Minimal');
    s.patchSetupSetting('theme', undefined);
    expect((s.model.setup as Record<string, unknown>).themes).toEqual(['Minimal']);
  });

  it('patchThemeEntry edits object entries and refuses strings', () => {
    const s = store();
    s.addThemeEntry('bare');
    s.addThemeEntry({ name: 'a', sourceDir: '/x' });
    const v0 = s.version;
    s.patchThemeEntry(0, { name: 'nope' }); // string entry: no-op, no bump
    expect(s.version).toBe(v0);
    s.patchThemeEntry(1, { sourceDir: '/y' });
    expect(s.model.setup?.themes).toEqual(['bare', { name: 'a', sourceDir: '/y' }]);
  });

  it('removeThemeEntry deletes the array wholesale when the last entry goes', () => {
    const s = store();
    s.addThemeEntry({ name: 'a', sourceDir: '/x' });
    s.removeThemeEntry(0);
    expect(s.model.setup?.themes).toBeUndefined(); // Save stays byte-stable
    expect(canonicalJson(s.model)).toBe(canonicalJson(baseModel()));
  });

  it('removeThemeEntry removes a community (string) entry too — the × works for both shapes', () => {
    const s = store();
    s.addThemeEntry('wasp');
    s.addThemeEntry({ name: 'a', sourceDir: '/x' });
    s.removeThemeEntry(0);
    expect(s.themeEntries()).toEqual([{ name: 'a', sourceDir: '/x' }]);
  });

  it('removeThemeEntry on an absent array is a no-op', () => {
    const s = store();
    const v0 = s.version;
    s.removeThemeEntry(0);
    expect(s.version).toBe(v0);
  });
});

describe('EditorStore onChange (plan 081)', () => {
  it('fires on every mutation and passes the bumped version', () => {
    const s = store();
    const seen: number[] = [];
    s.onChange(() => seen.push(s.version));
    s.moveAction({ sceneIndex: 0, actionIndex: 1 }, { sceneIndex: 0, actionIndex: 0 });
    s.insertAction(0, 0, { type: 'wait', ms: 50 });
    expect(seen).toEqual([s.version - 1, s.version]);
  });

  it('unsubscribe stops notifications (no version bump, no fire)', () => {
    const s = store();
    let fired = 0;
    const off = s.onChange(() => fired++);
    off();
    s.deleteAction(0, 0);
    expect(fired).toBe(0);
    expect(s.version).toBeGreaterThan(0); // touch still bumps the counter
  });
});

describe('clipboard (plan 093)', () => {
  it('copy → paste before/after lands at the right index', () => {
    const s = store();
    s.copyAction(0, 0);
    expect(s.hasClipboard()).toBe(true);
    expect(s.pasteAction(0, 1, 'before')).toEqual({ sceneIndex: 0, actionIndex: 1 });
    expect(s.scene(0).actions.map((a) => a.type)).toEqual(['wait', 'wait', 'press']);
    expect(s.pasteAction(0, 0, 'after')).toEqual({ sceneIndex: 0, actionIndex: 1 });
    expect(s.scene(0).actions.map((a) => a.type)).toEqual(['wait', 'wait', 'wait', 'press']);
  });

  it('cut removes the source and keeps a clone on the clipboard', () => {
    const s = store();
    s.cutAction(0, 0);
    expect(s.scene(0).actions.map((a) => a.type)).toEqual(['press']);
    expect(s.hasClipboard()).toBe(true);
    s.pasteAction(1, 0, 'before');
    expect(s.scene(1).actions[0]).toEqual({ type: 'wait', ms: 100 });
  });

  it('replace keeps the position and the pasted action takes it over', () => {
    const s = store();
    s.copyAction(0, 0); // wait
    s.pasteAction(0, 1, 'replace'); // replaces press
    expect(s.scene(0).actions).toHaveLength(2);
    expect(s.scene(0).actions[1]).toEqual({ type: 'wait', ms: 100 });
  });

  it('paste deep-clones — editing the pasted action never mutates the clipboard', () => {
    const s = store();
    s.copyAction(0, 0);
    s.pasteAction(1, 0, 'before');
    s.patchAction(1, 0, { ms: 777 });
    s.pasteAction(1, 0, 'after');
    expect(s.action(1, 1)).toEqual({ type: 'wait', ms: 100 }); // clipboard unchanged
  });

  it('id-bearing actions get a fresh -copy id on paste (stills ids never collide)', () => {
    const s = store();
    s.insertAction(0, 0, { type: 'screenshot', name: 'shot', id: 'shot-one' });
    s.copyAction(0, 0);
    const target = s.pasteAction(0, 1, 'after');
    expect(s.action(target.sceneIndex, target.actionIndex)).toMatchObject({
      type: 'screenshot',
      id: 'shot-one-copy',
    });
  });

  it('paste with an empty clipboard throws; empty clipboard reports hasClipboard false', () => {
    const s = store();
    expect(s.hasClipboard()).toBe(false);
    expect(() => s.pasteAction(0, 0, 'before')).toThrow(/empty clipboard/);
  });
});
