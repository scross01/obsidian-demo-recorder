/**
 * Editor model store (plan 035, Design decision 2): the client model is the
 * canonical JSON — a plain `VideoScript` minus `macros`. Every mutation goes
 * through this module's operations; no component mutates the model directly,
 * so the Save payload is always the full model.
 *
 * Plain TypeScript with zero Vue imports: mutations deep-clone nothing and
 * bump `version`; components read `version` inside computeds to re-render
 * (thin reactive wrapper — the STOP-condition restructuring, avoided).
 */
import type { Action, Scene, VideoScript } from '../../src/types.js';
import { ACTION_FIELDS, SCENE_FIELDS, STILL_ID_RE } from '../../src/editor-schema.js';

export type Selection =
  | { kind: 'action'; sceneIndex: number; actionIndex: number }
  | { kind: 'scene'; sceneIndex: number }
  /** Plan 071: a selected scene gap — focused but not editable (no settings). */
  | { kind: 'dead'; sceneIndex: number }
  /** Plan 077: `card` requests the Script tab's card sub-tab on selection. */
  | { kind: 'meta'; card?: 'titleCard' | 'endCard' }
  | null;

/** Which context the inspector's panel is showing (plan 068). Placement-
 *  independent: the tabs exist in the right rail and the bottom dock alike. */
export type PanelTab = 'script' | 'scene' | 'action';
/** Plan 077: sub-tabs OF the Script panel — General (id/title/format/size),
 *  then the two card groups whose fields move out of the flat list. */
export type MetaSubTab = 'general' | 'titleCard' | 'endCard';

export interface ActionRef {
  sceneIndex: number;
  actionIndex: number;
}

/** Where a clip's right-edge retime handle writes (Design decision 6b). */
export interface RetimeTarget {
  scope: 'action' | 'card';
  sceneIndex: number;
  actionIndex: number;
  /** titleCard / endCard for scope 'card'. */
  card?: 'titleCard' | 'endCard';
  field: string;
  unit: 'ms' | 's';
}

/**
 * Time-bearing field per action type, in the unit the model stores it in.
 * `transition.duration` and the card `duration`s are SECONDS; everything
 * else here is milliseconds. Only clips with an entry get a retime handle.
 */
export const RETIME_TARGETS: Partial<Record<Action['type'], { field: string; unit: 'ms' | 's' }>> =
  {
    wait: { field: 'ms', unit: 'ms' },
    type: { field: 'delay', unit: 'ms' },
    'type-in-file': { field: 'delay', unit: 'ms' },
    'wait-for': { field: 'timeout', unit: 'ms' },
    'mouse-move': { field: 'duration', unit: 'ms' },
    'mouse-click': { field: 'duration', unit: 'ms' },
    'move-cursor-to': { field: 'duration', unit: 'ms' },
    'overlay-show': { field: 'duration', unit: 'ms' },
    transition: { field: 'duration', unit: 's' },
  };

export class EditorStore {
  model: VideoScript;
  /** Bumped on every mutation — the thin-reactivity hook. */
  version = 0;
  /**
   * Mutation subscribers (plan 081). `version` is a plain field on a plain
   * object — Vue cannot track it, so a computed like
   * `computed(() => store.version)` NEVER re-fires and the board went stale
   * after every mutation (a drag moved the model; the DOM only looked right
   * because Sortable had moved the node itself). Subscribers close that gap
   * without making this Vue-free class depend on Vue.
   */
  private listeners = new Set<() => void>();
  /** Unknown keys the user accepted via "keep as-is — emitted verbatim". */
  private acceptedUnknown = new Set<string>();

  constructor(model: VideoScript) {
    this.model = model;
  }

  private touch(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  /**
   * Subscribe to mutations; returns the unsubscribe function. App.vue wires
   * this to a real ref so `version` re-renders the board.
   */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  // ── Actions ───────────────────────────────────────────────────────────

  /** Patch an action; `undefined` values delete the key (the JSON semantic). */
  patchAction(sceneIndex: number, actionIndex: number, patch: Record<string, unknown>): void {
    const action = this.action(sceneIndex, actionIndex) as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete action[key];
      else action[key] = value;
    }
    this.touch();
  }

  insertAction(sceneIndex: number, index: number, action: Action): void {
    const actions = this.scene(sceneIndex).actions;
    actions.splice(index, 0, action);
    this.touch();
  }

  /** Move one action; indices are pre-move positions (Sortable semantics). */
  moveAction(from: ActionRef, to: ActionRef): void {
    if (from.sceneIndex === to.sceneIndex && from.actionIndex === to.actionIndex) return;
    const fromScene = this.scene(from.sceneIndex);
    const [moved] = fromScene.actions.splice(from.actionIndex, 1);
    if (!moved) return;
    const targetScene = this.scene(to.sceneIndex);
    // After removal the item lands AT index `to` in both directions.
    targetScene.actions.splice(
      Math.min(Math.max(to.actionIndex, 0), targetScene.actions.length),
      0,
      moved,
    );
    this.touch();
  }

  deleteAction(sceneIndex: number, actionIndex: number): void {
    this.scene(sceneIndex).actions.splice(actionIndex, 1);
    this.touch();
  }

  /**
   * Duplicate (Design decision 7): deep clone; actions with `id` get a
   * `-copy` suffix re-validated against the plan-030 kebab/uniqueness rules.
   * Returns the index of the inserted copy.
   */
  duplicateAction(sceneIndex: number, actionIndex: number): number {
    const scene = this.scene(sceneIndex);
    const action = scene.actions[actionIndex] as Record<string, unknown>;
    const copy: Record<string, unknown> = JSON.parse(JSON.stringify(action));
    if (typeof copy.id === 'string' && copy.id) {
      copy.id = this.nextCopyId(copy.id);
    }
    scene.actions.splice(actionIndex + 1, 0, copy as unknown as Action);
    this.touch();
    return actionIndex + 1;
  }

  // ── Clipboard (plan 093) ──────────────────────────────────────────────
  // Session-state clipboard: the payload is an action object; the OS
  // clipboard is not touched (a hidden write would lose fidelity). One slot.
  private clipboard: Action | null = null;

  hasClipboard(): boolean {
    return this.clipboard !== null;
  }

  /** Deep-clone the action into the clipboard (same JSON round-trip as duplicateAction). */
  copyAction(sceneIndex: number, actionIndex: number): void {
    const action = this.scene(sceneIndex).actions[actionIndex];
    if (!action) return;
    this.clipboard = JSON.parse(JSON.stringify(action)) as Action;
  }

  /** Cut = copy + delete. The clipboard keeps a clone taken before the delete. */
  cutAction(sceneIndex: number, actionIndex: number): void {
    this.copyAction(sceneIndex, actionIndex);
    this.deleteAction(sceneIndex, actionIndex);
  }

  /**
   * Paste the clipboard before / after the action at (sceneIndex, actionIndex)
   * or replace it in place. The paste deep-clones again (the clipboard must
   * survive repeated pastes) and re-runs nextCopyId for id-bearing actions so
   * stills ids never collide. Returns the pasted clip's selection target.
   */
  pasteAction(
    sceneIndex: number,
    actionIndex: number,
    where: 'before' | 'after' | 'replace',
  ): { sceneIndex: number; actionIndex: number } {
    if (!this.clipboard) {
      throw new Error('paste with an empty clipboard');
    }
    const scene = this.scene(sceneIndex);
    const copy: Record<string, unknown> = JSON.parse(JSON.stringify(this.clipboard));
    if (typeof copy.id === 'string' && copy.id) {
      copy.id = this.nextCopyId(copy.id);
    }
    let at: number;
    if (where === 'replace') {
      scene.actions.splice(actionIndex, 1, copy as unknown as Action);
      at = actionIndex;
    } else {
      at = where === 'before' ? actionIndex : actionIndex + 1;
      scene.actions.splice(at, 0, copy as unknown as Action);
    }
    this.touch();
    return { sceneIndex, actionIndex: at };
  }

  /** First kebab-valid, unique `-copy` suffixed id (then -copy-2, -copy-3…). */
  nextCopyId(id: string): string {
    const used = new Set<string>();
    for (const scene of this.model.scenes) {
      for (const action of scene.actions) {
        if (action.type === 'screenshot' && typeof action.id === 'string') {
          used.add(action.id);
        }
      }
    }
    for (let n = 1; n < 100; n++) {
      const candidate = n === 1 ? `${id}-copy` : `${id}-copy-${n}`;
      if (!used.has(candidate) && STILL_ID_RE.test(candidate)) return candidate;
    }
    return `${id}-copy`; // validation surfaces the collision inline
  }

  // ── Scenes ────────────────────────────────────────────────────────────

  insertScene(index: number, scene: Scene): void {
    this.model.scenes.splice(index, 0, scene);
    this.touch();
  }

  moveScene(from: number, to: number): void {
    if (from === to) return;
    const [scene] = this.model.scenes.splice(from, 1);
    if (!scene) return;
    this.model.scenes.splice(Math.min(Math.max(to, 0), this.model.scenes.length), 0, scene);
    this.touch();
  }

  /** Apply a scene permutation (from the track-header drag). */
  reorderScenes(order: number[]): void {
    if (order.length !== this.model.scenes.length) return;
    if (order.every((v, i) => v === i)) return;
    this.model.scenes = order.map((i) => this.model.scenes[i]);
    this.touch();
  }

  deleteScene(index: number): void {
    this.model.scenes.splice(index, 1);
    this.touch();
  }

  patchScene(index: number, patch: Record<string, unknown>): void {
    const scene = this.scene(index) as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete scene[key];
      else scene[key] = value;
    }
    this.touch();
  }

  // ── Script meta + setup ───────────────────────────────────────────────

  /** Patch top-level meta keys; dotted keys (`titleCard.text`) descend. */
  patchMeta(patch: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(patch)) {
      this.setDotted(this.model as unknown as Record<string, unknown>, key, value);
    }
    this.touch();
  }

  patchSetup(patch: Record<string, unknown>): void {
    const setup = (this.model.setup ??= {}) as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete setup[key];
      else setup[key] = value;
    }
    this.touch();
  }

  patchVaultFile(index: number, patch: Record<string, unknown>): void {
    const files = this.vaultFiles();
    if (!files[index]) return;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete (files[index] as Record<string, unknown>)[key];
      else (files[index] as Record<string, unknown>)[key] = value;
    }
    this.touch();
  }

  addVaultFile(): void {
    const setup = (this.model.setup ??= {}) as VideoScript['setup'] & Record<string, unknown>;
    const vault = ((setup as Record<string, unknown>).vault ??= {}) as Record<string, unknown>;
    const files = (vault.files ??= []) as Array<{ path: string; content: string }>;
    files.push({ path: '', content: '' });
    this.touch();
  }

  removeVaultFile(index: number): void {
    const files = this.vaultFiles();
    files.splice(index, 1);
    this.touch();
  }

  vaultFiles(): Array<{ path: string; content: string }> {
    const vault = (this.model.setup as Record<string, unknown> | undefined)?.vault as
      Record<string, unknown> | undefined;
    return (vault?.files as Array<{ path: string; content: string }> | undefined) ?? [];
  }

  // ── Cards (plan 073) ──────────────────────────────────────────────────

  /** Default content for a card added from the board. */
  static readonly CARD_DEFAULTS: Record<
    'titleCard' | 'endCard',
    { text: string; duration: number }
  > = {
    titleCard: { text: 'Title', duration: 2 },
    endCard: { text: 'The End', duration: 2 },
  };

  /** Add a title or end card with usable defaults (no-op if it exists). */
  addCard(kind: 'titleCard' | 'endCard'): void {
    if (this.model[kind]) return;
    const d = EditorStore.CARD_DEFAULTS[kind];
    this.patchMeta({ [`${kind}.text`]: d.text, [`${kind}.duration`]: d.duration });
  }

  /** Remove a card wholesale (no-op if absent). */
  removeCard(kind: 'titleCard' | 'endCard'): void {
    if (!this.model[kind]) return;
    this.patchMeta({ [kind]: undefined });
  }

  // ── Core plugins (plan 078) ──────────────────────────────────────

  /** The script's core-plugin map, as sortable entries. Root-level
   *  `corePlugins` only — `setup.corePlugins` is read-only surface. */
  corePluginEntries(): Array<{ id: string; enabled: boolean }> {
    const map = this.model.corePlugins as Record<string, boolean> | undefined;
    if (!map) return [];
    return Object.keys(map)
      .sort()
      .map((id) => ({ id, enabled: !!map[id] }));
  }

  /** Set (or flip) one plugin. Empty/absent id is refused by the caller. */
  patchCorePlugin(id: string, enabled: boolean): void {
    if (!id) return;
    const map = (this.model.corePlugins ??= {}) as Record<string, boolean>;
    map[id] = enabled;
    this.touch();
  }

  /** Remove one plugin from the map; deletes `corePlugins` when empty. */
  removeCorePlugin(id: string): void {
    const map = this.model.corePlugins as Record<string, boolean> | undefined;
    if (!map || !(id in map)) return;
    delete map[id];
    if (Object.keys(map).length === 0) delete this.model.corePlugins;
    this.touch();
  }

  // ── Themes (plan 087) ──────────────────────────────────────────────

  /** Theme entries live at `setup.themes` (plan 085): community-install
   *  strings, local `{ name, sourceDir }` folders, or pinned community
   *  `{ name, version }` entries (plan 100; version = release tag). */
  themeEntries(): Array<string | { name: string; sourceDir?: string; version?: string }> {
    const themes = (this.model.setup as Record<string, unknown> | undefined)?.themes as
      Array<string | { name: string; sourceDir?: string; version?: string }> | undefined;
    return themes ?? [];
  }

  /** Names for the theme action's dropdown: object entries' names plus bare
   *  community-install strings (a string installs AND selects that name). */
  configuredThemeNames(): string[] {
    return this.themeEntries().map((t) => (typeof t === 'string' ? t : t.name));
  }

  /** Plugin names for the toggle-plugin action's dropdown (plan 096): object
   *  entries' ids plus bare community strings — a string stages an enabled
   *  plugin under its resolved id, and the id is what the action matches at
   *  runtime, so object ids are listed verbatim. */
  configuredPluginNames(): string[] {
    const plugins = (this.model.setup as Record<string, unknown> | undefined)?.plugins as
      Array<string | { id: string }> | undefined;
    return (plugins ?? []).map((p) => (typeof p === 'string' ? p : p.id));
  }

  addThemeEntry(
    entry: string | { name: string; sourceDir: string } | { name: string; version: string },
  ): void {
    const setup = (this.model.setup ??= {}) as Record<string, unknown>;
    const themes = (setup.themes ??= []) as Array<
      string | { name: string; sourceDir: string } | { name: string; version: string }
    >;
    themes.push(entry);
    this.touch();
  }

  patchThemeEntry(
    index: number,
    patch: Partial<{ name: string; sourceDir: string; version: string }>,
  ): void {
    const themes = this.themeEntries();
    const entry = themes[index];
    if (!entry || typeof entry === 'string') return; // strings are not patchable
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete entry[key as 'name' | 'sourceDir' | 'version'];
      else entry[key as 'name' | 'sourceDir' | 'version'] = value;
    }
    this.touch();
  }

  removeThemeEntry(index: number): void {
    const setup = this.model.setup as Record<string, unknown> | undefined;
    const themes = setup?.themes as Array<unknown> | undefined;
    if (!themes || !themes[index]) return;
    themes.splice(index, 1);
    if (themes.length === 0) {
      delete setup!.themes;
      // Byte-stable saves: an empty setup object left behind by addThemeEntry
      // would survive codegen as `setup: {}`.
      if (setup && Object.keys(setup).length === 0) delete this.model.setup;
    }
    this.touch();
  }

  // ── Community plugins (plan 097) ───────────────────────────────

  /** Plugin entries live at `setup.plugins` (plan 095): community-install
   *  strings (id or name) or local `{ id, sourceDir?, enabled? }` objects;
   *  plan 100 adds `version` (a GitHub release TAG pin; latest when absent). */
  pluginEntries(): Array<
    string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }
  > {
    const plugins = (this.model.setup as Record<string, unknown> | undefined)?.plugins as
      | Array<string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }>
      | undefined;
    return plugins ?? [];
  }

  addPluginEntry(
    entry: string | { id: string; sourceDir?: string; enabled?: boolean; version?: string },
  ): void {
    const setup = (this.model.setup ??= {}) as Record<string, unknown>;
    const plugins = (setup.plugins ??= []) as Array<
      string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }
    >;
    plugins.push(entry);
    this.touch();
  }

  /** Patch an object entry. Patching `enabled` on a STRING entry promotes it
   *  to `{ id, enabled }` first (design decision 4: a bare string always
   *  means "install enabled", so flipping it must materialize the object). */
  patchPluginEntry(
    index: number,
    patch: Partial<{ id: string; sourceDir: string; enabled: boolean; version: string }>,
  ): void {
    type PluginEntry = { id: string; sourceDir?: string; enabled?: boolean; version?: string };
    const applyPatch = (entry: PluginEntry, p: typeof patch): void => {
      for (const [key, value] of Object.entries(p)) {
        if (value === undefined) delete (entry as Record<string, unknown>)[key];
        else (entry as Record<string, unknown>)[key] = value;
      }
    };
    const plugins = this.pluginEntries();
    const current = plugins[index];
    if (!current) return;
    if (typeof current === 'string') {
      if (patch.enabled === undefined) return; // strings stay strings until enabled is patched
      const { enabled, ...rest } = patch;
      const promoted: PluginEntry = { id: current, enabled };
      applyPatch(promoted, rest); // the rest of the patch lands on the new object
      const arr = ((this.model.setup ??= {}) as Record<string, unknown>).plugins as PluginEntry[];
      arr[index] = promoted;
    } else {
      applyPatch(current, patch);
    }
    this.touch();
  }

  removePluginEntry(index: number): void {
    const setup = this.model.setup as Record<string, unknown> | undefined;
    const plugins = setup?.plugins as Array<unknown> | undefined;
    if (!plugins || !plugins[index]) return;
    plugins.splice(index, 1);
    if (plugins.length === 0) {
      delete setup!.plugins;
      // Byte-stable saves (same rule as removeThemeEntry).
      if (setup && Object.keys(setup).length === 0) delete this.model.setup;
    }
    this.touch();
  }

  /** Write a scalar `setup.settings` key (plan 097, default-theme picker):
   *  `undefined` (or '') deletes the key, then prunes empty `settings`/`setup`
   *  objects so saves stay byte-stable — no `settings: {}` litter. */
  patchSetupSetting(key: 'theme', value: string | undefined): void {
    const setup = (this.model.setup ??= {}) as Record<string, unknown>;
    if (value === undefined || value === '') {
      const settings = setup.settings as Record<string, unknown> | undefined;
      if (settings) {
        delete settings[key];
        if (Object.keys(settings).length === 0) delete setup.settings;
      }
    } else {
      ((setup.settings ??= {}) as Record<string, unknown>)[key] = value;
    }
    // add-created setup must not outlive its purpose (byte-stable saves).
    if (Object.keys(setup).length === 0) delete this.model.setup;
    this.touch();
  }

  // ── Unknown keys (Design decision 6) ──────────────────────────────────

  /** Unknown keys at a model location — candidates for the JSON drawer. */
  unknownKeysAt(selection: Selection): Array<{ key: string; value: unknown }> {
    const known = this.knownKeysAt(selection);
    const obj = this.objectAt(selection);
    if (!obj) return [];
    return Object.keys(obj)
      .filter((k) => !known.includes(k))
      .map((key) => ({ key, value: obj[key] }));
  }

  /** "keep as-is — emitted verbatim": accept every unknown key at `selection`. */
  acceptUnknownAt(selection: Selection): void {
    for (const { key } of this.unknownKeysAt(selection)) {
      this.acceptedUnknown.add(`${this.acceptKey(selection)}:${key}`);
    }
  }

  /** Unknown keys at `selection` the user has NOT accepted — these block save. */
  unacceptedUnknownKeys(selection: Selection): string[] {
    return this.unknownKeysAt(selection)
      .map(({ key }) => key)
      .filter((key) => !this.acceptedUnknown.has(`${this.acceptKey(selection)}:${key}`));
  }

  /** Unaccepted unknown keys across the WHOLE model — the save blocker. */
  allUnacceptedUnknownKeys(): string[] {
    const out: string[] = [];
    const root: Selection = { kind: 'meta' };
    out.push(...this.unacceptedUnknownKeys(root));
    this.model.scenes.forEach((scene, sceneIndex) => {
      out.push(...this.unacceptedUnknownKeys({ kind: 'scene', sceneIndex }));
      scene.actions.forEach((_, actionIndex) => {
        out.push(...this.unacceptedUnknownKeys({ kind: 'action', sceneIndex, actionIndex }));
      });
    });
    return out;
  }

  private acceptKey(selection: Selection): string {
    if (!selection) return 'meta';
    if (selection.kind === 'meta') return 'meta';
    // Plan 071: dead selections are never editable, so nothing is accepted at
    // them — but the key must still be collision-free with action keys.
    if (selection.kind === 'dead') return `dead:${selection.sceneIndex}`;
    if (selection.kind === 'scene') return `scene:${selection.sceneIndex}`;
    return `action:${selection.sceneIndex}:${selection.actionIndex}`;
  }

  private objectAt(selection: Selection): Record<string, unknown> | null {
    if (!selection || selection.kind === 'meta') {
      const m = this.model as unknown as Record<string, unknown>;
      return m;
    }
    // Plan 071: a gap has no object to edit — no unknown keys either.
    if (selection.kind === 'dead') return null;
    if (selection.kind === 'scene') {
      return this.scene(selection.sceneIndex) as unknown as Record<string, unknown>;
    }
    return this.action(selection.sceneIndex, selection.actionIndex) as Record<string, unknown>;
  }

  private knownKeysAt(selection: Selection): string[] {
    if (!selection || selection.kind === 'meta') {
      return [
        'id',
        'title',
        'format',
        'width',
        'height',
        'fps',
        'scenes',
        'setup',
        'titleCard',
        'endCard',
        'stills',
        'settings',
        'corePlugins',
      ];
    }
    if (selection.kind === 'dead') return []; // plan 071: a gap has no fields
    if (selection.kind === 'scene') {
      return [...SCENE_FIELDS.map((f) => f.key), 'actions'];
    }
    return [
      'type',
      ...ACTION_FIELDS[this.action(selection.sceneIndex, selection.actionIndex).type].map(
        (f) => f.key,
      ),
    ];
  }

  // ── Lookups ───────────────────────────────────────────────────────────

  scene(index: number): Scene {
    const scene = this.model.scenes[index];
    if (!scene) throw new Error(`scene ${index} out of range`);
    return scene;
  }

  action(sceneIndex: number, actionIndex: number): Action {
    const action = this.scene(sceneIndex).actions[actionIndex];
    if (!action) throw new Error(`scene ${sceneIndex} action ${actionIndex} out of range`);
    return action;
  }

  /** The retime target of a timeline clip, or null when it has no handle. */
  retimeTarget(selection: Selection): RetimeTarget | null {
    if (!selection) return null;
    if (selection.kind === 'action') {
      const action = this.action(selection.sceneIndex, selection.actionIndex);
      const target = RETIME_TARGETS[action.type];
      if (!target) return null;
      return {
        scope: 'action',
        sceneIndex: selection.sceneIndex,
        actionIndex: selection.actionIndex,
        field: target.field,
        unit: target.unit,
      };
    }
    return null;
  }

  private setDotted(obj: Record<string, unknown>, key: string, value: unknown): void {
    if (!key.includes('.')) {
      if (value === undefined) delete obj[key];
      else obj[key] = value;
      return;
    }
    const [head, ...rest] = key.split('.');
    let node = obj[head] as Record<string, unknown> | undefined;
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      node = {};
      obj[head] = node;
    }
    this.setDotted(node, rest.join('.'), value);
  }
}

/** A fresh scene with a unique id, for the Add-scene button. */
export function defaultScene(existing: Scene[]): Scene {
  let n = existing.length + 1;
  const ids = new Set(existing.map((s) => s.id));
  while (ids.has(`scene-${n}`)) n++;
  return { id: `scene-${n}`, name: `Scene ${n}`, actions: [] };
}
