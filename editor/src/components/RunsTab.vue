<script setup lang="ts">
import { ref } from 'vue';
import type { RunEntry } from '../api';

const props = defineProps<{
  runs: RunEntry[];
  running: boolean;
  logLines: string[];
  lastError: string | null;
}>();

const emit = defineEmits<{
  record: [stills: boolean];
  preview: [];
  stop: [];
}>();

const stills = ref(false);
</script>

<template>
  <div class="runs-scroll">
    <div class="run-controls">
      <button class="btn-record" :disabled="props.running" @click="emit('record', stills)">
        <span class="dot" /> RECORD
      </button>
      <button
        class="btn-preview"
        :disabled="props.running"
        title="Preview this script — runs against real Obsidian with cursor, overlays, and cards, but no capture"
        @click="emit('preview')"
      >
        PREVIEW
      </button>
      <label><input v-model="stills" type="checkbox" style="width: auto" /> stills-only run</label>
      <button v-if="props.running" class="btn-stop" @click="emit('stop')">Stop</button>
      <span v-if="props.lastError" style="color: #f7768e; font-size: 12px">{{
        props.lastError
      }}</span>
    </div>

    <div v-if="props.running || props.logLines.length > 0" class="live-log">
      <div v-for="(line, i) in props.logLines" :key="i">{{ line }}</div>
      <div v-if="props.running" class="active">▌</div>
    </div>

    <p v-if="props.runs.length === 0" class="placeholder" style="position: static">
      No runs yet — the run history lists every manifest.json under the script's output directory.
    </p>

    <div v-for="entry in props.runs" :key="entry.run" class="run-row">
      <span class="name">{{ entry.run }}</span>
      <span class="mono" v-if="entry.manifest?.generatedAt">{{ entry.manifest.generatedAt }}</span>
      <span class="mono">{{ entry.manifest?.stills?.length ?? 0 }} stills</span>
      <span class="mono" v-if="entry.manifest?.script?.file">{{ entry.manifest.script.file }}</span>
    </div>
    <div
      v-for="entry in props.runs.filter((r) => (r.media ?? []).length)"
      :key="entry.run + ':media'"
      class="run-media"
    >
      <span class="mono media-label">media</span>
      <span
        v-for="m in entry.media"
        :key="m.file"
        class="mono media-file"
        :class="{ earlier: m.fromEarlierRun }"
        :title="
          m.fromEarlierRun
            ? `from an earlier recording (modified ${m.mtime}) — this run did not write it`
            : `written by the most recent run (modified ${m.mtime})`
        "
      >
        {{ m.file }}{{ m.fromEarlierRun ? ' — earlier recording' : '' }}
      </span>
    </div>
  </div>
</template>
