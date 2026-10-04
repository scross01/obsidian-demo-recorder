<script setup lang="ts">
import { computed } from 'vue';
import { X } from 'lucide-vue-next';
import type { EditorState } from '../api';
import { secondsLabel } from '../timeline';

const props = defineProps<{
  state: EditorState | null;
  totalMs: number;
  running: boolean;
  editable: boolean;
  dirty: boolean;
  canSave: boolean;
  saving: boolean;
  /** Plan 061: Review mode is on, and whether a recording exists to review. */
  review: boolean;
  hasRecording: boolean;
}>();

const emit = defineEmits<{
  record: [];
  save: [];
  close: [];
  preview: [];
  review: [];
}>();

const scriptName = computed(() =>
  props.state?.script ? props.state.script.scriptPath.split('/').pop() : null,
);

const dims = computed(() => {
  const model = props.state?.script?.model;
  if (!model) return null;
  return `${model.width}×${model.height} · ${model.fps}fps`;
});

const modeLabel = computed(() => {
  if (!props.state?.script) return null;
  if (props.state.script.lossy) return 'read-only preview';
  return props.dirty ? 'edited' : 'editable';
});
</script>

<template>
  <header class="header">
    <span class="wordmark">obsidian-demo-recorder</span>
    <span v-if="scriptName" class="script-name">
      {{ scriptName }}<span class="sep">·</span>{{ modeLabel }}
      <span v-if="editable && dirty" class="dirty-dot" title="Unsaved changes" />
    </span>
    <button
      v-if="state?.script"
      class="btn-close"
      :disabled="running"
      title="Close this script — back to the open screen"
      @click="emit('close')"
    >
      <X :size="12" :stroke-width="2" />
    </button>
    <span class="header-spacer" />
    <span v-if="state?.script" class="totals">
      <b>TOTAL</b> {{ secondsLabel(totalMs) }} <span v-if="dims">· {{ dims }}</span>
    </span>
    <button
      v-if="editable"
      class="btn-save"
      :disabled="!canSave"
      :title="canSave ? 'Regenerate TypeScript and save (⌘S behavior: click)' : 'Nothing to save'"
      @click="emit('save')"
    >
      {{ saving ? 'SAVING…' : 'SAVE' }}
    </button>
    <button
      class="btn-preview"
      :class="{ on: props.review }"
      :disabled="!state?.script || running || !props.hasRecording"
      :title="
        props.hasRecording
          ? 'Review — play the recording against the script timeline'
          : 'Review — no recording in this script’s output directory yet; record one first'
      "
      @click="emit('review')"
    >
      REVIEW
    </button>
    <button
      class="btn-preview"
      :disabled="!state?.script || running"
      title="Preview this script — runs against real Obsidian with cursor, overlays, and cards, but no capture"
      @click="emit('preview')"
    >
      PREVIEW
    </button>
    <button
      class="btn-record"
      :class="{ recording: running }"
      :disabled="!state?.script || running"
      title="Record this script (spawns the real pipeline)"
      @click="emit('record')"
    >
      <span class="dot" /> {{ running ? 'RECORDING' : 'RECORD' }}
    </button>
  </header>
</template>
