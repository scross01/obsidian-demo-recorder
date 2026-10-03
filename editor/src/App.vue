<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import {
  api,
  ApiError,
  type EditorState,
  type LogEvent,
  type ExitEvent,
  type RunEntry,
} from './api';
import { buildTimeline, type Clip } from './timeline';
import { canonicalJson } from '../../src/editor-schema.js';
import { EditorStore, type Selection } from './store';
import HeaderBar from './components/HeaderBar.vue';
import TimelineTab from './components/TimelineTab.vue';
import StillsTab from './components/StillsTab.vue';
import RunsTab from './components/RunsTab.vue';
import Inspector from './components/Inspector.vue';
import Transport from './components/Transport.vue';
import OpenScreen from './components/OpenScreen.vue';

const state = ref<EditorState | null>(null);
const loadError = ref<string | null>(null);
// #stills / #runs deep-links open the editor on a given tab.
const tab = ref<'timeline' | 'stills' | 'runs'>(
  location.hash === '#stills' || location.hash === '#runs'
    ? (location.hash.slice(1) as 'stills' | 'runs')
    : 'timeline',
);
const zoomPx = 106; // px per second — the mock's "zoom 106 px/s"

// ── Authoring state (plan 035) ───────────────────────────────────────────
const store = shallowRef<EditorStore | null>(null);
const selection = ref<Selection>(null);
const version = computed(() => store.value?.version ?? 0);
const snap = ref(true); // snap retime drags to the 1 s grid
const saving = ref(false);
const saveBanner = ref<string | null>(null);
const saveError = ref<string | null>(null);
const saveErrors = ref<string[] | null>(null);
const reloadDialog = ref(false);
const closeDialog = ref(false);

const loadedModelJson = ref<string>('null');
const scriptHash = ref<string | null>(null);

const dirty = computed(
  () => store.value !== null && canonicalJson(store.value.model) !== loadedModelJson.value,
);
const blockingUnknown = computed(() => store.value?.allUnacceptedUnknownKeys() ?? []);
const canSave = computed(
  () => store.value !== null && dirty.value && blockingUnknown.value.length === 0 && !saving.value,
);

const selectedId = computed(() => {
  const sel = selection.value;
  if (!sel) return null;
  if (sel.kind === 'scene') return `scene:${sel.sceneIndex}`;
  if (sel.kind === 'action') return `a:${sel.sceneIndex}:${sel.actionIndex}`;
  return null;
});
const playheadMs = ref(0);

const totalMs = computed(() => {
  const model = store.value?.model ?? state.value?.script?.model;
  return model ? buildTimeline(model).totalMs : 0;
});

// Run state: one run at a time (the server enforces it with 409).
const running = ref(false);
const logLines = ref<string[]>([]);
const runError = ref<string | null>(null);
const runs = ref<RunEntry[]>([]);
const stillsRefreshKey = ref(0);
let eventSource: EventSource | null = null;

async function refreshRuns(): Promise<void> {
  try {
    runs.value = (await api.runs()).runs;
    stillsRefreshKey.value++;
  } catch {
    // The runs list is best-effort; the timeline works without it.
  }
}

onMounted(async () => {
  try {
    state.value = await api.state();
    await refreshRuns();
    loadStore();
  } catch (e) {
    loadError.value = (e as Error).message;
  }
});

/** Create the authoring store when a pure-data script is loaded. */
function loadStore(): void {
  const info = state.value?.script;
  if (info && !info.lossy) {
    store.value = new EditorStore(info.model);
    loadedModelJson.value = canonicalJson(info.model);
    scriptHash.value = info.hash;
  } else {
    store.value = null;
  }
}

function onSelect(clip: Clip | null): void {
  if (!clip) {
    selection.value = null;
    return;
  }
  if (clip.kind === 'action') {
    selection.value = {
      kind: 'action',
      sceneIndex: clip.sceneIndex,
      actionIndex: clip.actionIndex,
    };
  } else if (clip.kind === 'card') {
    // Cards are script-meta fields (titleCard/endCard) — select meta.
    selection.value = { kind: 'meta' };
  } else {
    selection.value = { kind: 'meta' };
  }
}

async function save(): Promise<void> {
  if (!store.value || !canSave.value || !scriptHash.value) return;
  saving.value = true;
  saveBanner.value = null;
  saveError.value = null;
  saveErrors.value = null;
  try {
    const res = await api.save(store.value.model, scriptHash.value);
    scriptHash.value = res.hash;
    loadedModelJson.value = canonicalJson(store.value.model);
    saveBanner.value = 'Saved — TypeScript regenerated.';
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      reloadDialog.value = true;
    } else if (e instanceof ApiError) {
      saveError.value = e.message;
      saveErrors.value = e.errors ?? null;
    } else {
      saveError.value = (e as Error).message;
    }
  } finally {
    saving.value = false;
  }
}

function reloadFromDisk(): void {
  location.reload();
}

function discardLocalEdits(): void {
  reloadDialog.value = false;
  state.value = null;
  // Re-fetch state and rebuild the store from what is on disk.
  void (async () => {
    state.value = await api.state();
    await refreshRuns();
    loadStore();
  })();
}

async function startRecord(stills = false, preview = false): Promise<void> {
  if (!state.value?.script || running.value) return;
  runError.value = null;
  try {
    const { run } = await api.record({ stills, preview });
    running.value = true;
    logLines.value = [];
    tab.value = 'runs';
    eventSource = new EventSource(`/api/events?run=${encodeURIComponent(run)}`);
    eventSource.onmessage = (e: MessageEvent<string>) => {
      const event = JSON.parse(e.data) as LogEvent | ExitEvent;
      if (event.type === 'log') {
        logLines.value.push(event.line);
      } else if (event.type === 'exit') {
        running.value = false;
        logLines.value.push(
          `— exited with code ${event.code}` +
            (event.artifacts.length
              ? ` · artifacts: ${event.artifacts.join(', ')}`
              : event.preview
                ? ' · no artifacts (preview)'
                : ''),
        );
        eventSource?.close();
        eventSource = null;
        void refreshRuns();
      }
    };
    eventSource.onerror = () => {
      // The server closes the stream after the exit event; nothing to do.
    };
  } catch (e) {
    runError.value = (e as Error).message;
  }
}

async function stopRecord(): Promise<void> {
  try {
    await api.stop();
  } catch (e) {
    runError.value = (e as Error).message;
  }
}

function onScrub(ms: number): void {
  playheadMs.value = ms;
}

/**
 * Open screen hand-off (plan 037): a script was opened/created server-side;
 * re-fetch state and rebuild the authoring store from it (the same refresh
 * flow the "Discard my edits" path uses).
 */
async function onOpened(): Promise<void> {
  state.value = await api.state();
  await refreshRuns();
  loadStore();
}

/**
 * Close the loaded script and return to the open screen (plan 044) — the
 * server keeps running, so a different project can load without restarting
 * the CLI. Unsaved changes prompt first; the server refuses while a run is
 * active, so stay quiet while `running`.
 */
function closeScript(): void {
  if (!state.value?.script || running.value) return;
  if (dirty.value) {
    closeDialog.value = true;
    return;
  }
  void doClose();
}

async function doClose(): Promise<void> {
  closeDialog.value = false;
  saveBanner.value = null;
  saveError.value = null;
  saveErrors.value = null;
  try {
    await api.close();
    selection.value = null;
    playheadMs.value = 0;
    tab.value = 'timeline';
    state.value = await api.state();
    await refreshRuns();
    loadStore(); // script is now null — OpenScreen renders
  } catch (e) {
    saveError.value = (e as Error).message;
  }
}
</script>

<template>
  <div class="app">
    <HeaderBar
      :state="state"
      :total-ms="totalMs"
      :running="running"
      :editable="store !== null"
      :dirty="dirty"
      :can-save="canSave"
      :saving="saving"
      @record="startRecord(false)"
      @save="save"
      @close="closeScript"
      @preview="startRecord(false, true)"
    />

    <nav class="tabs">
      <button
        v-for="t in ['timeline', 'stills', 'runs'] as const"
        :key="t"
        class="tab"
        :class="{ active: tab === t }"
        @click="tab = t"
      >
        {{ t[0].toUpperCase() + t.slice(1) }}
      </button>
      <span class="zoom">zoom {{ zoomPx }} px/s</span>
      <label v-if="store" class="snap-toggle" title="Snap retiming drags to the 1 s grid">
        <input v-model="snap" type="checkbox" /> snap 1s
      </label>
      <span v-if="saveBanner" class="save-banner ok">{{ saveBanner }}</span>
      <span v-if="saveError" class="save-banner err">
        {{ saveError }}
        <button v-if="saveErrors" class="link" @click="saveErrors = null">dismiss</button>
      </span>
    </nav>
    <div v-if="saveErrors && saveErrors.length" class="validation-panel">
      <p class="validation-title">Save refused — fix these and save again:</p>
      <ul>
        <li v-for="(err, i) in saveErrors" :key="i" class="mono">{{ err }}</li>
      </ul>
    </div>

    <div class="workarea">
      <main class="main">
        <p v-if="loadError" class="placeholder">Editor server unreachable: {{ loadError }}</p>

        <template v-else-if="state">
          <div v-if="state.scriptError" class="placeholder">
            Script failed to load: {{ state.scriptError }}
          </div>

          <OpenScreen v-else-if="!state.script" :recents="state.recents" @opened="onOpened" />

          <div v-else-if="state.script?.lossy" class="lossy-banner">
            <h2>Read-only preview</h2>
            <p>{{ state.script.lossyReason ?? 'this script is not editable' }}</p>
            <p v-if="state.script.lossyLine" class="mono">
              first offense: <span class="line-ref">line {{ state.script.lossyLine }}</span>
            </p>
            <p>Record still works. Editable scripts are pure-data defineScript object literals.</p>
          </div>

          <template v-else-if="state.script && store">
            <TimelineTab
              v-show="tab === 'timeline'"
              :model="store.model"
              :version="version"
              :playhead-ms="playheadMs"
              :selected-id="selectedId"
              :selection="selection"
              :snap="snap"
              :store="store"
              @select="onSelect"
              @select-scene="selection = $event"
              @scrub="onScrub"
            />
            <StillsTab v-show="tab === 'stills'" :refresh-key="stillsRefreshKey" />
            <RunsTab
              v-show="tab === 'runs'"
              :runs="runs"
              :running="running"
              :log-lines="logLines"
              :last-error="runError"
              @record="startRecord($event)"
              @preview="startRecord(false, true)"
              @stop="stopRecord"
            />
          </template>
        </template>

        <Transport
          v-if="state?.script && !state.script.lossy"
          :playhead-ms="playheadMs"
          :total-ms="totalMs"
          :running="running"
          @scrub="onScrub"
          @record="startRecord(false)"
          @preview="startRecord(false, true)"
        />
      </main>

      <Inspector :store="store" :selection="selection" :version="version" />
    </div>

    <div v-if="reloadDialog" class="dialog-backdrop">
      <div class="dialog">
        <h3>File changed on disk</h3>
        <p>
          The script file was modified outside this editor since you loaded it. Saving over it would
          discard those changes.
        </p>
        <div class="dialog-actions">
          <button class="btn" @click="reloadDialog = false">Keep editing</button>
          <button class="btn primary" @click="reloadFromDisk">Reload from disk</button>
          <button class="btn" @click="discardLocalEdits">Discard my edits</button>
        </div>
      </div>
    </div>
    <div v-if="closeDialog" class="dialog-backdrop">
      <div class="dialog">
        <h3>Close without saving?</h3>
        <p>This script has unsaved changes.</p>
        <div class="dialog-actions">
          <button class="btn" @click="closeDialog = false">Keep editing</button>
          <button class="btn primary" @click="doClose">Discard and close</button>
        </div>
      </div>
    </div>
  </div>
</template>
