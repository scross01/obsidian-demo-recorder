<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ChevronDown, ChevronRight, ChevronUp, ChevronsDown, ChevronsUp } from 'lucide-vue-next';
import { estimateActionMs } from '../../../src/action-duration.js';
import {
  ACTION_FIELDS,
  SCENE_FIELDS,
  SCRIPT_META_FIELDS,
  defaultAction,
  type FieldSpec,
} from '../../../src/editor-schema.js';
import { ACTION_DESCRIPTIONS } from '../../../src/action-summary.js';
import { ACTION_ICONS } from '../action-icons';
import ActionDialog from './ActionDialog.vue';
import type { EditorStore, MetaSubTab, PanelTab, Selection } from '../store';

/**
 * Schema-driven inspector (plan 035, Design decision 6): the selected clip's
 * form is generated from the FieldSpec table; scene fields when a track
 * header is selected; script meta when nothing is (vault files live in the
 * selected. Unknown keys surface as a JSON drawer that blocks save until
 * removed or accepted ("keep as-is — emitted verbatim"). Plan 075 moved vault
 * file editing to the Vault tab; this panel keeps setup's other keys
 * read-only.
 */

const props = withDefaults(
  defineProps<{
    store: EditorStore | null;
    selection: Selection;
    version: number;
    /** Plan 068: where the panel docks — the approved right rail or the bottom
     *  of the page. Pure layout; the tabs behave identically in both. */
    placement?: 'right' | 'bottom';
  }>(),
  { placement: 'right' },
);

const emit = defineEmits<{ navigate: [selection: Selection] }>();

// ── Panel tabs (plan 068) ─────────────────────────────────────────────────

const panelTab = ref<PanelTab>('script');
/** Plan 077: the Script tab's sub-tab — General, or one of the card groups. */
const metaTab = ref<MetaSubTab>('general');

/** A deliberate tab click is an override; the Script tab opens on General. */
function selectPanelTab(t: PanelTab): void {
  panelTab.value = t;
  if (t === 'script') metaTab.value = 'general';
}

/** Plan 077: the always-available wholesale clear for a card. Takes the full
 *  sub-tab union because the template passes `metaTab` straight through. */
function removeCard(kind: MetaSubTab): void {
  if (kind === 'general') return; // unreachable from the card sub-tab heads
  props.store?.removeCard(kind);
  metaTab.value = 'general'; // the card's fields are gone; step back
}

/** The scene the Scene tab edits — the selected scene, or the scene an
 *  action belongs to. This is the whole point of the tab strip. */
const contextSceneIndex = computed<number | null>(() => {
  const s = props.selection;
  if (s?.kind === 'scene') return s.sceneIndex;
  if (s?.kind === 'action') return s.sceneIndex;
  return null;
});

/** The action the Action tab edits, if the selection is one. */
const contextAction = computed(() => {
  const s = props.selection;
  return s?.kind === 'action' ? s : null;
});

// ── Context (kicker) ──────────────────────────────────────────────────────

/**
 * The context the panel is editing: the ACTIVE TAB resolved against the
 * selection. Selection decides *what is available*; the tab decides *what is
 * shown*. Everything below this line reads `ctx`, never `props.selection`.
 */
const ctx = computed<Selection>(() => {
  void props.version;
  // Plan 071: a dead selection overrides the tabs — a gap has no Scene/Action
  // context to resolve, and the dead panel replaces the field form outright.
  if (props.selection?.kind === 'dead') return props.selection;
  const tab = panelTab.value;
  if (tab === 'action') return contextAction.value; // null → "select an action"
  if (tab === 'scene') {
    const i = contextSceneIndex.value;
    return i === null ? null : { kind: 'scene', sceneIndex: i };
  }
  return { kind: 'meta' }; // the Script tab is always available
});

/** A new selection activates its own tab; a deliberate tab click is an
 *  override that survives until the selection changes again. */
watch(
  () => props.selection,
  (s) => {
    if (s?.kind === 'action') panelTab.value = 'action';
    else if (s?.kind === 'scene') panelTab.value = 'scene';
    else {
      panelTab.value = 'script';
      // Plan 077: a card selection lands on its sub-tab; the watcher's
      // branches must run BEFORE the meta fallback (plan STOP condition).
      metaTab.value = s?.kind === 'meta' && s.card ? s.card : 'general';
    }
  },
);

const kicker = computed(() => {
  const s = ctx.value;
  if (!props.store || !s) return ['SCRIPT'];
  if (s.kind === 'meta') return ['SCRIPT'];
  if (s.kind === 'dead') return [`SC ${s.sceneIndex + 1}`, 'gap'];
  if (s.kind === 'scene')
    return [`SC ${s.sceneIndex + 1}`, `${props.store.scene(s.sceneIndex).actions.length} actions`];
  const parts = [`SC ${s.sceneIndex + 1}`, `ACT ${s.actionIndex + 1}`];
  const ms = estimateActionMs(props.store.action(s.sceneIndex, s.actionIndex));
  parts.push(`${(ms / 1000).toFixed(1)}s`);
  return parts;
});

const actionType = computed(() => {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return null;
  return props.store.action(s.sceneIndex, s.actionIndex).type;
});

// ── Dotted get/set for script-meta fields ─────────────────────────────────

function getDotted(obj: Record<string, unknown>, key: string): unknown {
  let node: unknown = obj;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

const modelObj = computed(() => props.store?.model as unknown as Record<string, unknown>);

function metaValue(key: string): unknown {
  return modelObj.value ? getDotted(modelObj.value, key) : undefined;
}

function sceneValue(key: string): unknown {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'scene') return undefined;
  return (props.store.scene(s.sceneIndex) as unknown as Record<string, unknown>)[key];
}

function actionValue(key: string): unknown {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return undefined;
  return (props.store.action(s.sceneIndex, s.actionIndex) as unknown as Record<string, unknown>)[
    key
  ];
}

// ── Field editing ─────────────────────────────────────────────────────────

/** Local state for `raw` JSON textareas and per-field inline errors. */
const rawText = ref<Record<string, string>>({});
const fieldErrors = ref<Record<string, string>>({});

watch(ctx, () => {
  rawText.value = {};
  fieldErrors.value = {};
});

function rawKey(prefix: string, field: FieldSpec): string {
  return `${prefix}:${field.key}`;
}

function rawTextFor(prefix: string, field: FieldSpec, value: unknown): string {
  const k = rawKey(prefix, field);
  if (!(k in rawText.value)) {
    rawText.value[k] = value === undefined ? '' : JSON.stringify(value, null, 2);
  }
  return rawText.value[k];
}

function fieldError(key: string): string | null {
  return fieldErrors.value[key] ?? null;
}

const fieldList = computed<
  Array<{ field: FieldSpec; value: unknown; prefix: string; error: string | null }>
>(() => {
  const s = ctx.value;
  if (!props.store) return [];
  if (s?.kind === 'dead') return []; // plan 071: a gap renders the note, never fields
  if (s?.kind === 'action' && actionType.value) {
    const prefix = `a:${s.sceneIndex}:${s.actionIndex}`;
    return ACTION_FIELDS[actionType.value].map((field) => ({
      field,
      value: actionValue(field.key),
      prefix,
      error: fieldError(`${prefix}:${field.key}`),
    }));
  }
  if (s?.kind === 'scene') {
    const prefix = `scene:${s.sceneIndex}`;
    return SCENE_FIELDS.map((field) => ({
      field,
      value: sceneValue(field.key),
      prefix,
      error: fieldError(`${prefix}:${field.key}`),
    }));
  }
  // Plan 077: the Script tab's card fields moved into sub-tabs. Still the
  // same SCRIPT_META_FIELDS source — this slices at render time. Plan 078:
  // fields with a dedicated surface (corePlugins → the Vault page) are
  // hidden from the generic form everywhere.
  const metaFields = SCRIPT_META_FIELDS.filter((f) => {
    if (f.hidden) return false;
    if (metaTab.value === 'general')
      return !f.key.startsWith('titleCard.') && !f.key.startsWith('endCard.');
    return f.key.startsWith(`${metaTab.value}.`);
  });
  return metaFields.map((field) => ({
    field,
    value: metaValue(field.key),
    prefix: 'meta',
    error: fieldError(`meta:${field.key}`),
  }));
});

function isMeta(): boolean {
  const s = ctx.value;
  return !s || s.kind === 'meta';
}

function applyValue(field: FieldSpec, value: unknown): void {
  // "Nothing selected" IS the script-meta selection (decision 6).
  const s = ctx.value ?? { kind: 'meta' as const };
  if (!props.store) return;
  const patch = { [field.key]: value };
  if (s.kind === 'action') props.store.patchAction(s.sceneIndex, s.actionIndex, patch);
  else if (s.kind === 'scene') props.store.patchScene(s.sceneIndex, patch);
  else props.store.patchMeta(patch);
}

function prefixFor(): string {
  const s = ctx.value;
  if (!s) return 'meta';
  if (s.kind === 'action') return `a:${s.sceneIndex}:${s.actionIndex}`;
  if (s.kind === 'scene') return `scene:${s.sceneIndex}`;
  return 'meta';
}

/** Set-or-delete semantics: optional empty string clears the key. */
function commitField(field: FieldSpec, raw: string): void {
  if (!props.store) return;
  const errKey = `${prefixFor()}:${field.key}`;

  if (field.kind === 'raw') {
    const text = raw.trim();
    if (text === '') {
      if (field.optional) {
        applyValue(field, undefined);
        delete fieldErrors.value[errKey];
        return;
      }
      fieldErrors.value[errKey] = 'required';
      return;
    }
    try {
      const parsed = JSON.parse(text) as unknown;
      applyValue(field, parsed);
      delete fieldErrors.value[errKey];
    } catch (e) {
      fieldErrors.value[errKey] = `invalid JSON: ${(e as Error).message}`;
    }
    return;
  }

  if (field.kind === 'number') {
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) {
      if (field.optional) {
        applyValue(field, undefined);
        delete fieldErrors.value[errKey];
      } else {
        fieldErrors.value[errKey] = 'required number';
      }
      return;
    }
    applyValue(field, n);
    delete fieldErrors.value[errKey];
    return;
  }

  // plan 096: checkbox fields commit 'true'/'false' strings from the change
  // event — normalize to a real boolean (validation rejects non-booleans).
  if (field.kind === 'boolean') {
    applyValue(field, raw === 'true');
    delete fieldErrors.value[errKey];
    return;
  }

  if (field.kind === 'select') {
    if (raw === '') {
      if (field.optional) applyValue(field, undefined);
      else fieldErrors.value[errKey] = 'required';
      return;
    }
    applyValue(field, raw);
    delete fieldErrors.value[errKey];
    return;
  }

  // string / text / selector
  if (raw === '') {
    if (field.optional) {
      applyValue(field, undefined);
      delete fieldErrors.value[errKey];
    } else {
      applyValue(field, '');
      fieldErrors.value[errKey] = `required — save is refused while this is empty`;
    }
    return;
  }
  applyValue(field, raw);
  delete fieldErrors.value[errKey];
}

/** Map a FieldKind to the control to render. */
function controlKind(field: FieldSpec): string {
  if (field.kind === 'text' || field.kind === 'raw') return 'textarea';
  if (field.kind === 'select') return 'select';
  return 'input';
}

// Plan 087: live suggestions for dynamicOptions fields (datalist source).
const configuredThemeNames = computed(() => {
  void props.version;
  return props.store?.configuredThemeNames() ?? [];
});

// Plan 096: toggle-plugin's dropdown — the setup.plugins entries.
const configuredPluginNames = computed(() => {
  void props.version;
  return props.store?.configuredPluginNames() ?? [];
});

// Plan 089: static per-field suggestion lists, keyed by the same composite
// the field ids use, so each datalist attaches to exactly its field.
const suggestedOptionsLists = computed(() => {
  const out: Record<string, readonly string[]> = {};
  for (const fields of Object.values(ACTION_FIELDS)) {
    for (const field of fields) {
      if (field.suggestedOptions) out[field.key] = field.suggestedOptions;
    }
  }
  return out;
});

// ── Unknown keys drawer ───────────────────────────────────────────────────

const unknownDrawerOpen = ref(false);
const unknownKeys = computed(() => {
  void props.version;
  if (!props.store) return [];
  return props.store.unknownKeysAt(ctx.value);
});
const unacceptedUnknown = computed(() => {
  void props.version;
  if (!props.store) return [];
  return props.store.unacceptedUnknownKeys(ctx.value);
});

function removeUnknownKey(key: string): void {
  const s = ctx.value ?? { kind: 'meta' as const };
  if (!props.store) return;
  if (s.kind === 'action')
    props.store.patchAction(s.sceneIndex, s.actionIndex, { [key]: undefined });
  else if (s.kind === 'scene') props.store.patchScene(s.sceneIndex, { [key]: undefined });
  else props.store.patchMeta({ [key]: undefined });
}

function acceptUnknown(): void {
  props.store?.acceptUnknownAt(ctx.value);
}

// ── Move / duplicate / delete (decisions 5 + 7) ───────────────────────────

function moveWithin(delta: -1 | 1): void {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return;
  const to = s.actionIndex + delta;
  if (to < 0 || to >= props.store.scene(s.sceneIndex).actions.length) return;
  props.store.moveAction(
    { sceneIndex: s.sceneIndex, actionIndex: s.actionIndex },
    { sceneIndex: s.sceneIndex, actionIndex: to },
  );
  emit('navigate', { kind: 'action', sceneIndex: s.sceneIndex, actionIndex: to });
}

function moveAcross(delta: -1 | 1): void {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return;
  const target = s.sceneIndex + delta;
  if (target < 0 || target >= props.store.model.scenes.length) return;
  const index = Math.min(s.actionIndex, props.store.scene(target).actions.length);
  props.store.moveAction(
    { sceneIndex: s.sceneIndex, actionIndex: s.actionIndex },
    { sceneIndex: target, actionIndex: index },
  );
  emit('navigate', { kind: 'action', sceneIndex: target, actionIndex: index });
}

function duplicate(): void {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return;
  const newIndex = props.store.duplicateAction(s.sceneIndex, s.actionIndex);
  emit('navigate', { kind: 'action', sceneIndex: s.sceneIndex, actionIndex: newIndex });
}

function deleteAction(): void {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return;
  props.store.deleteAction(s.sceneIndex, s.actionIndex);
  emit('navigate', null);
}

function duplicateCopyId(): string | null {
  const s = ctx.value;
  if (!props.store || s?.kind !== 'action') return null;
  const action = props.store.action(s.sceneIndex, s.actionIndex) as { id?: string };
  return typeof action.id === 'string' ? props.store.nextCopyId(action.id) : null;
}

// ── Add action (plan 086: the shared searchable ActionDialog — this panel's
// inline group list duplicated the shared picker rows and had no search) ──

const dialogOpen = ref(false);

function addOf(type: keyof typeof ACTION_FIELDS): void {
  const s = ctx.value;
  if (!props.store) return;
  const sceneIndex = s?.kind === 'scene' ? s.sceneIndex : s?.kind === 'action' ? s.sceneIndex : 0;
  const index = props.store.scene(sceneIndex).actions.length;
  props.store.insertAction(sceneIndex, index, defaultAction(type));
  dialogOpen.value = false;
  emit('navigate', { kind: 'action', sceneIndex, actionIndex: index });
}

// ── Setup: other keys read-only (vault files moved to VaultTab, plan 075) ──

const setupOtherKeys = computed(() => {
  void props.version;
  const setup = modelObj.value?.setup as Record<string, unknown> | undefined;
  if (!setup) return [];
  return Object.keys(setup).filter((k) => k !== 'vault');
});

/** The type cast lives in script — `<unknown>` inside a template mustache parses as HTML. */
function setupValueJson(key: string): string {
  const setup = modelObj.value?.setup as Record<string, unknown> | undefined;
  return JSON.stringify(setup?.[key], null, 2);
}
</script>

<template>
  <aside class="inspector" :class="{ 'is-bottom': placement === 'bottom' }">
    <!-- Plan 087: suggestions for dynamicOptions fields (theme names) -->
    <datalist id="configured-themes">
      <option v-for="name in configuredThemeNames" :key="name" :value="name" />
    </datalist>
    <!-- Plan 096: staged plugin ids/names (toggle-plugin) -->
    <datalist id="configured-plugins">
      <option v-for="name in configuredPluginNames" :key="name" :value="name" />
    </datalist>
    <!-- Plan 089: per-field static suggestions (press keys, panel names);
         keyed by field key — key/panel are unique among suggested fields. -->
    <datalist v-for="(opts, key) in suggestedOptionsLists" :key="key" :id="`suggested-${key}`">
      <option v-for="opt in opts" :key="opt" :value="opt" />
    </datalist>
    <!-- Plan 068: Script / Scene / Action tabs. Placement-independent. With
         nothing selected, Scene and Action have nothing to edit — they grey
         out rather than vanish, so the strip stays learnable. -->
    <div v-if="store" class="panel-tabs" role="tablist">
      <button
        v-for="t in ['script', 'scene', 'action'] as const"
        :key="t"
        class="panel-tab"
        role="tab"
        :aria-selected="panelTab === t"
        :disabled="
          t === 'scene' ? contextSceneIndex === null : t === 'action' && contextAction === null
        "
        @click="selectPanelTab(t)"
      >
        {{ t === 'script' ? 'Script' : t === 'scene' ? 'Scene' : 'Action' }}
      </button>
    </div>
    <!-- Plan 077: the Script tab's card sub-tabs. Hidden for a dead selection
         (a gap short-circuits ctx, so sub-tab clicks would visibly do nothing)
         and for lossy scripts (the whole panel body is store-gated, plan 068). -->
    <div
      v-if="store && panelTab === 'script' && selection?.kind !== 'dead'"
      class="meta-subtabs"
      role="tablist"
    >
      <button
        v-for="t in ['general', 'titleCard', 'endCard'] as const"
        :key="t"
        class="meta-subtab"
        role="tab"
        :class="{ on: metaTab === t }"
        :aria-selected="metaTab === t"
        @click="metaTab = t"
      >
        {{ t === 'general' ? 'General' : t === 'titleCard' ? 'Title card' : 'End card' }}
      </button>
    </div>
    <template v-if="store">
      <p class="kicker mono">
        <template v-for="(part, i) in kicker" :key="i">
          <span>{{ part }}</span>
          <template v-if="i < kicker.length - 1"> · </template>
        </template>
      </p>

      <!-- Plan 090: the Action tab opens with what the action IS — icon,
           type name, one-line description — before any fields. -->
      <div v-if="panelTab === 'action' && actionType" class="action-header">
        <component :is="ACTION_ICONS[actionType]" :size="16" :stroke-width="2" />
        <div>
          <p class="action-header-type mono">{{ actionType }}</p>
          <p class="action-header-desc">{{ ACTION_DESCRIPTIONS[actionType] }}</p>
        </div>
      </div>

      <!-- Plan 071: a selected scene gap acknowledges focus with a grey board
           outline and explains itself here — no settings exist for a gap. -->
      <div v-if="ctx?.kind === 'dead'" class="dead-panel">
        <p class="hint">
          Scene gap — no settings. This is the hold after the scene's last action plus the
          inter-scene delay; the time comes from the scene itself, not from anywhere you can edit
          here.
        </p>
        <p class="hint">Select the scene's header row to change its timing.</p>
      </div>
      <template v-else>
        <!-- Plan 077: each card sub-tab carries the wholesale clear — it works
             even when the card has duration 0 (no board clip exists to ×). -->
        <div
          v-if="panelTab === 'script' && (metaTab === 'titleCard' || metaTab === 'endCard')"
          class="meta-subtab-head"
        >
          <button
            v-if="modelObj?.[metaTab]"
            class="btn-mini danger"
            :title="`Remove the ${metaTab === 'titleCard' ? 'title' : 'end'} card and all its settings`"
            @click="removeCard(metaTab)"
          >
            remove card
          </button>
          <span v-else class="hint">
            No {{ metaTab === 'titleCard' ? 'title' : 'end' }} card yet — add one from the board or
            set Text below.
          </span>
        </div>
        <!-- Schema form. One wrapper so bottom mode can lay the fields out in
             columns (plan 068); the drawers and op-rows below stay full-width. -->
        <div class="fields">
          <div v-for="entry in fieldList" :key="entry.prefix + entry.field.key" class="field">
            <label :for="`fld-${entry.prefix}-${entry.field.key}`">
              {{ entry.field.label.toUpperCase() }}
              <em v-if="entry.field.optional" class="opt">opt</em>
            </label>

            <select
              v-if="controlKind(entry.field) === 'select'"
              :id="`fld-${entry.prefix}-${entry.field.key}`"
              :value="entry.value === undefined ? '' : String(entry.value)"
              @change="commitField(entry.field, ($event.target as HTMLSelectElement).value)"
            >
              <option v-if="entry.field.optional" value="">—</option>
              <option v-for="opt in entry.field.options" :key="opt" :value="opt">{{ opt }}</option>
            </select>

            <textarea
              v-else-if="controlKind(entry.field) === 'textarea'"
              :id="`fld-${entry.prefix}-${entry.field.key}`"
              :class="{ 'raw-err': entry.error }"
              :value="
                entry.field.kind === 'raw'
                  ? rawTextFor(entry.prefix, entry.field, entry.value)
                  : String(entry.value ?? '')
              "
              rows="2"
              @change="commitField(entry.field, ($event.target as HTMLTextAreaElement).value)"
              @input="
                entry.field.kind === 'raw' &&
                (rawText[rawKey(entry.prefix, entry.field)] = (
                  $event.target as HTMLTextAreaElement
                ).value)
              "
            />

            <input
              v-else-if="entry.field.kind === 'number'"
              :id="`fld-${entry.prefix}-${entry.field.key}`"
              type="number"
              step="any"
              :value="entry.value === undefined ? '' : Number(entry.value)"
              @change="commitField(entry.field, ($event.target as HTMLInputElement).value)"
            />

            <!-- Plan 096: boolean fields render as the Vault tab's checkbox
                 pattern (.plugin-toggle — checkbox + state text, no new CSS). -->
            <label
              v-else-if="entry.field.kind === 'boolean'"
              class="plugin-toggle"
              :for="`fld-${entry.prefix}-${entry.field.key}`"
            >
              <input
                :id="`fld-${entry.prefix}-${entry.field.key}`"
                type="checkbox"
                :checked="entry.value === true"
                @change="
                  commitField(entry.field, String(($event.target as HTMLInputElement).checked))
                "
              />
              {{ entry.value === true ? 'enabled' : 'disabled' }}
            </label>

            <!-- Plan 087/089: suggested-value inputs — a plain text input
                 with an attached datalist. Free-typing stays valid; the list
                 only helps. -->
            <template v-else-if="entry.field.dynamicOptions === 'configuredThemes'">
              <input
                :id="`fld-${entry.prefix}-${entry.field.key}`"
                type="text"
                list="configured-themes"
                :class="{ 'raw-err': entry.error }"
                :value="entry.value === undefined ? '' : String(entry.value)"
                @change="commitField(entry.field, ($event.target as HTMLInputElement).value)"
              />
              <p v-if="configuredThemeNames.length === 0" class="field-help">
                No themes configured — add one on the Vault tab, or type the name of a theme
                installed outside setup.
              </p>
            </template>

            <!-- Plan 096: same datalist pattern, sourced from setup.plugins. -->
            <template v-else-if="entry.field.dynamicOptions === 'configuredPlugins'">
              <input
                :id="`fld-${entry.prefix}-${entry.field.key}`"
                type="text"
                list="configured-plugins"
                :class="{ 'raw-err': entry.error }"
                :value="entry.value === undefined ? '' : String(entry.value)"
                @change="commitField(entry.field, ($event.target as HTMLInputElement).value)"
              />
              <p v-if="configuredPluginNames.length === 0" class="field-help">
                No plugins staged — add one on the Vault tab, or type the id of a plugin staged
                outside setup.
              </p>
            </template>

            <input
              v-else-if="entry.field.suggestedOptions"
              :id="`fld-${entry.prefix}-${entry.field.key}`"
              type="text"
              :list="`suggested-${entry.field.key}`"
              :class="{ 'raw-err': entry.error }"
              :value="entry.value === undefined ? '' : String(entry.value)"
              @change="commitField(entry.field, ($event.target as HTMLInputElement).value)"
            />

            <input
              v-else
              :id="`fld-${entry.prefix}-${entry.field.key}`"
              type="text"
              :class="{ 'raw-err': entry.error }"
              :value="entry.value === undefined ? '' : String(entry.value)"
              @change="commitField(entry.field, ($event.target as HTMLInputElement).value)"
            />

            <p v-if="entry.error" class="field-error">{{ entry.error }}</p>
            <p v-else-if="entry.field.help" class="field-help">{{ entry.field.help }}</p>
          </div>
        </div>

        <p v-if="ctx?.kind === 'action' && ACTION_FIELDS[actionType!]?.length === 0" class="hint">
          This action has no editable fields.
        </p>

        <!-- Unknown keys drawer (decision 6) -->
        <div v-if="unknownKeys.length" class="unknown-drawer">
          <button class="drawer-toggle" @click="unknownDrawerOpen = !unknownDrawerOpen">
            unknown keys ({{ unknownKeys.length }}) — {{ unacceptedUnknown.length }} block save
            <span class="chev">
              <component
                :is="unknownDrawerOpen ? ChevronDown : ChevronRight"
                :size="12"
                :stroke-width="2"
              />
            </span>
          </button>
          <div v-if="unknownDrawerOpen" class="drawer-body">
            <div v-for="entry in unknownKeys" :key="entry.key" class="unknown-entry">
              <div class="unknown-head">
                <span class="mono">{{ entry.key }}</span>
                <button class="btn-mini danger" @click="removeUnknownKey(entry.key)">remove</button>
              </div>
              <pre class="mono">{{ JSON.stringify(entry.value, null, 2) }}</pre>
            </div>
            <p v-if="unacceptedUnknown.length" class="hint">
              These keys are not in the schema. Remove them, or keep them — they are emitted
              verbatim on save.
            </p>
            <button v-if="unacceptedUnknown.length" class="btn" @click="acceptUnknown">
              keep as-is — emitted verbatim
            </button>
          </div>
        </div>

        <!-- Action move / duplicate / delete (decisions 5 + 7) -->
        <div v-if="ctx?.kind === 'action'" class="op-row">
          <button
            class="btn-mini"
            title="Move up in track"
            :disabled="ctx.actionIndex === 0"
            @click="moveWithin(-1)"
          >
            <ChevronUp :size="12" :stroke-width="2" />
          </button>
          <button
            class="btn-mini"
            title="Move down in track"
            :disabled="ctx.actionIndex >= store.scene(ctx.sceneIndex).actions.length - 1"
            @click="moveWithin(1)"
          >
            <ChevronDown :size="12" :stroke-width="2" />
          </button>
          <button
            class="btn-mini"
            title="Move to previous scene"
            :disabled="ctx.sceneIndex === 0"
            @click="moveAcross(-1)"
          >
            <ChevronsUp :size="12" :stroke-width="2" />
          </button>
          <button
            class="btn-mini"
            title="Move to next scene"
            :disabled="ctx.sceneIndex >= store.model.scenes.length - 1"
            @click="moveAcross(1)"
          >
            <ChevronsDown :size="12" :stroke-width="2" />
          </button>
          <span class="op-spacer" />
          <button class="btn-mini" @click="duplicate">duplicate</button>
          <button class="btn-mini danger" @click="deleteAction">delete</button>
        </div>
        <p v-if="ctx?.kind === 'action' && duplicateCopyId()" class="hint mono">
          next copy id: {{ duplicateCopyId() }}
        </p>

        <!-- Add action: the shared searchable dialog (plan 086) -->
        <div v-if="ctx && ctx.kind !== 'meta'" class="add-action">
          <button class="btn" @click="dialogOpen = true">+ add action</button>
        </div>
        <ActionDialog
          :open="dialogOpen ? 'Add action' : null"
          @choose="addOf"
          @close="dialogOpen = false"
        />

        <!-- Plan 075: vault file editing moved to its own Vault tab; the
           read-only setup keys stay with the script's read-only surface. -->
        <template v-if="isMeta()">
          <h3 v-if="setupOtherKeys.length" class="group-title">setup · other keys (read-only)</h3>
          <div v-for="key in setupOtherKeys" :key="key" class="field">
            <label>{{ key.toUpperCase() }}</label>
            <pre class="mono readonly-json">{{ setupValueJson(key) }}</pre>
          </div>
        </template>
      </template>
    </template>

    <template v-else>
      <p class="hint" style="margin-top: 0">Nothing selected.</p>
      <p class="hint">
        Click a clip on the timeline to inspect its action. The playhead scrubs with the pointer.
      </p>
    </template>
  </aside>
</template>
