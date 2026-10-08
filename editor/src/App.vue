<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import {
  api,
  ApiError,
  type EditorState,
  type LogEvent,
  type ExitEvent,
  type ReviewMedia,
  type RunEntry,
} from './api';
import { buildTimeline, type Clip } from './timeline';
import ActionPalette from './components/ActionPalette.vue';
import { buildSyncMap, type Sidecar } from './sync';
import { shouldShowPlayer, type Tab } from './review-view';
import { canonicalJson } from '../../src/editor-schema.js';
import { EditorStore, type Selection } from './store';
import { selectionForClip } from './selection';
import HeaderBar from './components/HeaderBar.vue';
import TimelineTab from './components/TimelineTab.vue';
import {
  buildRegions,
  clampZoom,
  laneSpanMs,
  MAX_PX_PER_SEC,
  MIN_PX_PER_SEC,
  PX_PER_SEC,
} from './regions';
import OutputTab from './components/OutputTab.vue';
import VaultTab from './components/VaultTab.vue';
import SourceTab from './components/SourceTab.vue';
import { errorClips } from './errors';
import RunsTab from './components/RunsTab.vue';
import ReviewPlayer from './components/ReviewPlayer.vue';
import Inspector from './components/Inspector.vue';
import type { PanelTab } from './store';
import Transport from './components/Transport.vue';
import OpenScreen from './components/OpenScreen.vue';

const state = ref<EditorState | null>(null);
const loadError = ref<string | null>(null);
// #output / #runs deep-links open the editor on a given tab; #review also
// turns Review on (plan 064 — the one deep link that needs more than a tab
// swap). #stills is the legacy alias for #output (renamed in plan 074).
const reviewOn = ref(location.hash === '#review');
/** #output is canonical; #stills is the legacy alias (renamed in plan 074). */
function resolveHashTab(hash: string): Tab {
  const t = hash.slice(1);
  if (t === 'stills') return 'output';
  if (t === 'output' || t === 'runs' || t === 'vault' || t === 'source') return t;
  return 'timeline';
}
const tab = ref<Tab>(resolveHashTab(location.hash));
// Plan 072: px per second — the board's zoom (was a dead literal readout).
const zoomPx = ref(PX_PER_SEC);

function stepZoom(dir: 1 | -1): void {
  zoomPx.value = clampZoom(zoomPx.value * (dir === 1 ? 2 : 0.5));
}

function fmtZoom(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

// ── Authoring state (plan 035) ───────────────────────────────────────────
const store = shallowRef<EditorStore | null>(null);
const selection = ref<Selection>(null);
// Plan 081: bumped by the store's onChange subscription in loadStore() — a
// computed over the store's plain `version` field never re-fires.
const version = ref(0);
const snap = ref(true); // snap retime drags to the 1 s grid

// Plan 084: optional action palette left of the timeline. Persisted per
// browser like the inspector placement; a localStorage failure must not
// break the editor.
const PALETTE_KEY = 'odr.palette';
const paletteOpen = ref(readPalette());

function readPalette(): boolean {
  try {
    return localStorage.getItem(PALETTE_KEY) === 'open';
  } catch {
    return false;
  }
}
function togglePalette(): void {
  paletteOpen.value = !paletteOpen.value;
  try {
    localStorage.setItem(PALETTE_KEY, paletteOpen.value ? 'open' : 'closed');
  } catch {
    /* private mode: session-only */
  }
}

// Plan 086: the palette is a row-oriented 220px column, meaningless inside
// the bottom dock's flex-column workarea (it spanned the full width above
// the board — the "palette takes over" defect). Pure predicate, exported
// from the store module so a test can pin it.
const paletteEffective = computed(
  () => paletteOpen.value && panel.value !== 'bottom' && tab.value === 'timeline',
);

/** Scene the palette's click-append targets: the selected action/scene. */
const paletteSceneIndex = computed(() => {
  const s = selection.value;
  if (s?.kind === 'action' || s?.kind === 'scene' || s?.kind === 'dead') return s.sceneIndex;
  return 0;
});

// ── Inspector placement (plan 068) ──────────────────────────────────────────
// The approved right rail by default; bottom docking opt-in. Persisted per
// browser; a localStorage failure (private mode, file://) must not break the
// editor.
type Placement = 'right' | 'bottom';
const PANEL_KEY = 'odr.panel';
const panel = ref<Placement>(readPlacement());

function readPlacement(): Placement {
  try {
    return localStorage.getItem(PANEL_KEY) === 'bottom' ? 'bottom' : 'right';
  } catch {
    return 'right';
  }
}
function setPlacement(next: Placement): void {
  panel.value = next;
  try {
    localStorage.setItem(PANEL_KEY, next);
  } catch {
    // Non-fatal: the toggle still works for this session.
  }
}
const saving = ref(false);
const saveBanner = ref<string | null>(null);
const saveError = ref<string | null>(null);
const saveErrors = ref<string[] | null>(null);
const reloadDialog = ref(false);

// Plan 090: which clips block save — parsed from the server's validation
// error strings so the board can outline them red. Cleared on successful
// save (saveErrors resets there).
const errorClipSet = computed(() => errorClips(saveErrors.value ?? []));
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
  if (sel.kind === 'dead') return `dead:${sel.sceneIndex}`;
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
// Plan 092: bumps when the file may have changed on disk (open, save, apply)
// so the Source tab re-fetches. The save path bumps it too — the model save
// regenerates the file the Source tab shows.
const sourceRefreshKey = ref(0);
let eventSource: EventSource | null = null;

// ── Review (plan 061) ─────────────────────────────────────────────────────
// One shared playhead between the board and the video. Time flows video →
// board; a seek is always user-initiated (clip click, scrub, action step) and
// sets the board itself, so the two never fight.

const media = ref<ReviewMedia[]>([]);
const chosenFile = ref<string | null>(null);
const sidecar = ref<Sidecar | null>(null);
const videoDurationMs = ref(0);
const player = ref<InstanceType<typeof ReviewPlayer> | null>(null);
const videoFile = computed(
  () => chosenFile.value ?? media.value.find((m) => m.kind === 'video')?.file ?? null,
);
const videoSrc = computed(() => (videoFile.value ? api.videoUrl(videoFile.value) : ''));

const builtTimeline = computed(() => {
  const model = store.value?.model ?? state.value?.script?.model;
  return model ? buildTimeline(model) : null;
});

const syncMap = computed(() => {
  const built = builtTimeline.value;
  if (!built) return null;
  return buildSyncMap(built, sidecar.value, {
    videoDurationMs: videoDurationMs.value || undefined,
    recordedScriptHash: sidecar.value?.script?.hash,
    currentScriptHash: state.value?.script?.hash,
    fps: store.value?.model.fps ?? state.value?.script?.model.fps,
  });
});

/** Status shown by the player: the sync map's verdict, or 'none' when there
 *  is no recording at all to describe. */
const syncStatus = computed(() => {
  if (!videoFile.value) return 'none' as const;
  return syncMap.value?.status ?? ('estimated' as const);
});

/** Plan 066: the player and its empty state belong to the Timeline tab alone —
 *  on Stills/Runs they rendered above (and read as overlapping) that tab's
 *  content. `shouldShowBoard` guards the lossy branch's board the same way. */
const playerVisible = computed(() => shouldShowPlayer(tab.value, reviewOn.value));

/** The clip the video is on, so the board can keep it in view while playing. */
const activeClipId = computed(() => syncMap.value?.clipAt(playheadMs.value)?.id ?? null);

// ── Measurement lane (plan 063) ─────────────────────────────────────────────
// The recorded program, drawn under the ruler. Nothing here exists without a
// sidecar: the board must render pixel-identically when there is no recording
// to measure against, so every prop below is empty/undefined in that case.

/** A sidecar with markers is the only thing that makes the lane meaningful. */
const hasSidecar = computed(() => (sidecar.value?.markers?.length ?? 0) > 0);

/** The board's own estimate of where each action starts, keyed by
 *  "sceneIndex:actionIndex". Read from buildTimeline's own clips rather than
 *  re-derived from estimateActionMs arithmetic — two derivations would drift
 *  apart and the drift numbers would become noise. */
const estimatedStarts = computed(() => {
  const map = new Map<string, number>();
  for (const track of builtTimeline.value?.tracks ?? []) {
    for (const clip of track.clips) {
      if (clip.kind === 'action') map.set(`${clip.sceneIndex}:${clip.actionIndex}`, clip.startMs);
    }
  }
  return map;
});

const sceneModel = computed(() => store.value?.model ?? state.value?.script?.model);

const regionModel = computed(() =>
  buildRegions(sidecar.value?.markers ?? [], {
    videoDurationMs: videoDurationMs.value || undefined,
    // NaN is the "unknown estimate" signal, so an action the board has no
    // clip for reports 0 drift rather than a fabricated number.
    estimatedStartMs: (sceneIndex, actionIndex) =>
      estimatedStarts.value.get(`${sceneIndex}:${actionIndex}`) ?? Number.NaN,
    sceneName: (i) => sceneModel.value?.scenes[i]?.name ?? '',
  }),
);

const laneRegions = computed(() => (hasSidecar.value ? regionModel.value.regions : []));
const laneActionMarks = computed(() => (hasSidecar.value ? regionModel.value.actionMarks : []));
const laneProgramMs = computed(() =>
  hasSidecar.value ? laneSpanMs(regionModel.value) : undefined,
);
const laneStatus = computed(() => syncMap.value?.status ?? ('estimated' as const));

async function refreshReview(): Promise<void> {
  try {
    const [list, side] = await Promise.all([api.media(), api.timeline()]);
    media.value = list;
    sidecar.value = side;
    if (!list.some((m) => m.file === chosenFile.value)) {
      chosenFile.value = list.find((m) => m.kind === 'video')?.file ?? null;
    }
  } catch {
    // Review is best-effort: the board works without it (same posture as the
    // runs list).
  }
}

function seekVideo(ms: number): void {
  if (!reviewOn.value) return;
  player.value?.seekTo(ms);
}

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
    await reloadState();
  } catch (e) {
    loadError.value = (e as Error).message;
  }
});

/**
 * Plan 092: the mount sequence, reusable — the Source tab's Apply reuses it
 * to reload the model from the server instead of a full page reload (a
 * targeted re-fetch; the hash, store and selection all stay in place).
 */
async function reloadState(): Promise<void> {
  state.value = await api.state();
  await refreshRuns();
  await refreshReview();
  loadStore();
}

/** Create the authoring store when a pure-data script is loaded. */
function loadStore(): void {
  const info = state.value?.script;
  if (info && !info.lossy) {
    const s = new EditorStore(info.model);
    store.value = s;
    // Plan 081: store.version is a plain field — a computed over it never
    // re-fires, and the board went stale after every mutation. The store
    // notifies subscribers instead; this ref is what the template passes down.
    s.onChange(() => {
      version.value = s.version;
    });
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
  // Review: clicking a clip seeks the video to where that clip really began.
  // Only action clips have a measured start; cards and dead time fall back to
  // the board's own position.
  const target = syncMap.value?.seekTo(clip);
  if (target !== null && target !== undefined) {
    playheadMs.value = target;
    seekVideo(target);
  }
  // Plan 080: the mapping lives in selection.ts — pure, exhaustively
  // switched over the clip kinds (the old else-to-meta fallback is what sent
  // key-overlay clicks to the script-meta pane).
  selection.value = selectionForClip(clip);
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
    sourceRefreshKey.value++; // plan 092: the Source tab shows the regenerated file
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
        void refreshReview();
        // A finished recording is the moment to look at it: land in Review on
        // the take that was just written (unless the run was a preview, which
        // writes nothing).
        const fresh = event.artifacts.find((a) => a.endsWith('.mp4'));
        if (fresh) {
          chosenFile.value = pathBasename(fresh);
          reviewOn.value = true;
          tab.value = 'timeline';
          playheadMs.value = 0;
        }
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
  // Dragging the board's playhead drags the video — the other half of the
  // shared timeline.
  seekVideo(ms);
}

/** Video → board. */
function onVideoTime(ms: number): void {
  playheadMs.value = ms;
}

function onVideoDuration(ms: number): void {
  videoDurationMs.value = ms;
}

function toggleReview(): void {
  reviewOn.value = !reviewOn.value;
}

/** Step the video one action boundary at a time (Review's debugging loop). */
function stepAction(dir: 1 | -1): void {
  const sync = syncMap.value;
  if (!sync) return;
  const target = sync.step(dir, playheadMs.value);
  if (target === null) return;
  playheadMs.value = target;
  seekVideo(target);
}

function pickTake(file: string): void {
  chosenFile.value = file;
  playheadMs.value = 0;
  // A different take is a different video: its duration decides the drift
  // check, so reset it and let metadata set the real one again.
  videoDurationMs.value = 0;
  sidecar.value = null;
  void refreshReview();
}

function pathBasename(p: string): string {
  return p.replace(/\\/g, '/').split('/').pop() ?? p;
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
  sourceRefreshKey.value++; // plan 092: a new script's source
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
      :review="reviewOn"
      :has-recording="media.length > 0"
      @record="startRecord(false)"
      @save="save"
      @close="closeScript"
      @preview="startRecord(false, true)"
      @review="toggleReview"
    />

    <nav class="tabs">
      <button
        v-for="t in ['vault', 'timeline', 'runs', 'output', 'source'] as const"
        :key="t"
        class="tab"
        :class="{ active: tab === t }"
        :aria-current="tab === t ? 'page' : undefined"
        @click="tab = t"
      >
        {{ t[0].toUpperCase() + t.slice(1) }}
      </button>
      <span class="zoom">
        <button
          class="zoom-step"
          title="Zoom out (÷2)"
          aria-label="Zoom out"
          :disabled="zoomPx <= MIN_PX_PER_SEC"
          @click="stepZoom(-1)"
        >
          −
        </button>
        zoom {{ fmtZoom(zoomPx) }} px/s
        <button
          class="zoom-step"
          title="Zoom in (×2) — or Ctrl/Cmd + wheel on the board"
          aria-label="Zoom in"
          :disabled="zoomPx >= MAX_PX_PER_SEC"
          @click="stepZoom(1)"
        >
          +
        </button>
      </span>
      <label v-if="store" class="snap-toggle" title="Snap retiming drags to the 1 s grid">
        <input v-model="snap" type="checkbox" /> snap 1s
      </label>
      <button
        v-if="store"
        class="panel-toggle-btn"
        :class="{ on: paletteOpen }"
        :aria-pressed="paletteOpen"
        :disabled="panel === 'bottom'"
        :title="
          panel === 'bottom'
            ? 'Palette is available only with the inspector on the right'
            : 'Toggle the action palette (left of the timeline)'
        "
        @click="togglePalette"
      >
        Palette
      </button>
      <span class="panel-toggle" role="group" aria-label="Inspector placement">
        <button
          class="panel-toggle-btn"
          :class="{ on: panel === 'right' }"
          title="Inspector on the right (default)"
          @click="setPlacement('right')"
        >
          Right
        </button>
        <button
          class="panel-toggle-btn"
          :class="{ on: panel === 'bottom' }"
          title="Inspector docked at the bottom"
          @click="setPlacement('bottom')"
        >
          Bottom
        </button>
      </span>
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

    <div class="workarea" :class="{ 'is-bottom': panel === 'bottom' }">
      <!-- Plan 084: optional left palette; shown only on the timeline tab
           (it exists to feed the board). -->
      <ActionPalette
        v-if="paletteEffective && store"
        :store="store"
        :selected-scene-index="paletteSceneIndex"
        draggable-rows
        @navigate="selection = $event"
      />
      <main class="main" :class="{ review: reviewOn }">
        <p v-if="loadError" class="placeholder">Editor server unreachable: {{ loadError }}</p>

        <template v-else-if="state">
          <div v-if="state.scriptError" class="placeholder">
            Script failed to load: {{ state.scriptError }}
          </div>

          <OpenScreen v-else-if="!state.script" :recents="state.recents" @opened="onOpened" />

          <!-- A script is loaded from here down (plan 066). ONE ReviewPlayer
               serves both branches — editable and lossy (lossy scripts are
               exactly the ones you cannot debug otherwise) — rendered FIRST so
               the `.main.review` flex column pins it above the board, and only
               on the Timeline tab while Review is on; its "No recording to
               review" empty state is scoped the same way. -->
          <template v-else>
            <ReviewPlayer
              v-if="playerVisible"
              ref="player"
              :src="videoSrc"
              :file-name="videoFile ?? ''"
              :takes="media"
              :sync="syncMap"
              :status="syncStatus"
              :duration-ms="videoDurationMs"
              :running="running"
              @time="onVideoTime"
              @duration="onVideoDuration"
              @seek="seekVideo"
              @step="stepAction"
              @pick="pickTake"
              @record="startRecord(false)"
            />

            <template v-if="state.script?.lossy">
              <div class="lossy-banner">
                <h2>Read-only preview</h2>
                <p>{{ state.script.lossyReason ?? 'this script is not editable' }}</p>
                <p v-if="state.script.lossyLine" class="mono">
                  first offense: <span class="line-ref">line {{ state.script.lossyLine }}</span>
                </p>
                <p>
                  Record still works. Editable scripts are pure-data defineScript object literals.
                </p>
              </div>
              <!-- Plan 061: lossy scripts get the board too, read-only. They are
                   exactly the scripts you cannot easily debug otherwise, so
                   hiding the timeline from them was backwards. -->
              <TimelineTab
                v-show="tab === 'timeline'"
                :store="null"
                :model="state.script.model"
                v-model:px-per-sec="zoomPx"
                :version="0"
                :playhead-ms="playheadMs"
                :selected-id="selectedId"
                :selection="selection"
                :snap="false"
                :reveal-clip-id="activeClipId"
                :lanes="laneRegions"
                :action-marks="laneActionMarks"
                :program-ms="laneProgramMs"
                :sync-status="laneStatus"
                :error-clips="errorClipSet"
                @select="onSelect"
                @select-scene="selection = $event"
                @scrub="onScrub"
                @seek="onScrub"
              />
              <OutputTab v-show="tab === 'output'" :refresh-key="stillsRefreshKey" />
              <VaultTab
                v-show="tab === 'vault'"
                :store="null"
                :model="state.script.model"
                :version="0"
              />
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
              <SourceTab
                v-show="tab === 'source'"
                :editable="false"
                :lossy="true"
                :refresh-key="sourceRefreshKey"
              />
            </template>

            <template v-else-if="store">
              <TimelineTab
                v-show="tab === 'timeline'"
                :model="store.model"
                v-model:px-per-sec="zoomPx"
                :version="version"
                :playhead-ms="playheadMs"
                :selected-id="selectedId"
                :selection="selection"
                :snap="snap"
                :store="store"
                :reveal-clip-id="activeClipId"
                :lanes="laneRegions"
                :action-marks="laneActionMarks"
                :program-ms="laneProgramMs"
                :sync-status="laneStatus"
                :error-clips="errorClipSet"
                @select="onSelect"
                @select-scene="selection = $event"
                @scrub="onScrub"
                @seek="onScrub"
              />
              <OutputTab v-show="tab === 'output'" :refresh-key="stillsRefreshKey" />
              <VaultTab
                v-show="tab === 'vault'"
                :store="store"
                :model="store.model"
                :version="version"
              />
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
              <SourceTab
                v-show="tab === 'source'"
                :editable="store !== null"
                :lossy="false"
                :refresh-key="sourceRefreshKey"
                @applied="reloadState"
              />
            </template>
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

      <Inspector :store="store" :selection="selection" :version="version" :placement="panel" />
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
