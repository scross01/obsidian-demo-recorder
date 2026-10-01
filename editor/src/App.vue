<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, type EditorState, type LogEvent, type ExitEvent, type RunEntry } from './api';
import { buildTimeline, type Clip } from './timeline';
import HeaderBar from './components/HeaderBar.vue';
import TimelineTab from './components/TimelineTab.vue';
import StillsTab from './components/StillsTab.vue';
import RunsTab from './components/RunsTab.vue';
import Inspector from './components/Inspector.vue';
import Transport from './components/Transport.vue';

const state = ref<EditorState | null>(null);
const loadError = ref<string | null>(null);
// #stills / #runs deep-links open the editor on a given tab.
const tab = ref<'timeline' | 'stills' | 'runs'>(
  location.hash === '#stills' || location.hash === '#runs'
    ? (location.hash.slice(1) as 'stills' | 'runs')
    : 'timeline',
);
const zoomPx = 106; // px per second — the mock's "zoom 106 px/s"

const selected = ref<Clip | null>(null);
const selectedId = computed(() => selected.value?.id ?? null);
const playheadMs = ref(0);

const totalMs = computed(() => {
  const model = state.value?.script?.model;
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
  } catch (e) {
    loadError.value = (e as Error).message;
  }
});

async function startRecord(stills = false): Promise<void> {
  if (!state.value?.script || running.value) return;
  runError.value = null;
  try {
    const { run } = await api.record(stills);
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
            (event.artifacts.length ? ` · artifacts: ${event.artifacts.join(', ')}` : ''),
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
</script>

<template>
  <div class="app">
    <HeaderBar :state="state" :total-ms="totalMs" :running="running" @record="startRecord(false)" />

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
    </nav>

    <div class="workarea">
      <main class="main">
        <p v-if="loadError" class="placeholder">Editor server unreachable: {{ loadError }}</p>

        <template v-else-if="state">
          <div v-if="state.scriptError" class="placeholder">
            Script failed to load: {{ state.scriptError }}
          </div>

          <div v-else-if="state.script?.lossy" class="lossy-banner">
            <h2>Read-only preview</h2>
            <p>{{ state.script.lossyReason ?? 'this script is not editable' }}</p>
            <p v-if="state.script.lossyLine" class="mono">
              first offense: <span class="line-ref">line {{ state.script.lossyLine }}</span>
            </p>
            <p>Record still works. Editable scripts are pure-data defineScript object literals.</p>
          </div>

          <template v-else-if="state.script">
            <TimelineTab
              v-show="tab === 'timeline'"
              :model="state.script.model"
              :playhead-ms="playheadMs"
              :selected-id="selectedId"
              @select="selected = $event"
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
              @stop="stopRecord"
            />
          </template>

          <div v-else class="placeholder">
            No script loaded — launch with
            <span class="mono">obsidian-demo-recorder editor &lt;script&gt;</span>
          </div>
        </template>

        <Transport
          v-if="state?.script && !state.script.lossy"
          :playhead-ms="playheadMs"
          :total-ms="totalMs"
          :running="running"
          @scrub="onScrub"
          @record="startRecord(false)"
        />
      </main>

      <Inspector :clip="selected" />
    </div>
  </div>
</template>
