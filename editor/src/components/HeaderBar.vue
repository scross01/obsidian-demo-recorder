<script setup lang="ts">
import { computed } from 'vue';
import type { EditorState } from '../api';
import { secondsLabel } from '../timeline';

const props = defineProps<{
  state: EditorState | null;
  totalMs: number;
  running: boolean;
}>();

const emit = defineEmits<{ record: [] }>();

const scriptName = computed(() =>
  props.state?.script ? props.state.script.scriptPath.split('/').pop() : null,
);

const dims = computed(() => {
  const model = props.state?.script?.model;
  if (!model) return null;
  return `${model.width}×${model.height} · ${model.fps}fps`;
});
</script>

<template>
  <header class="header">
    <span class="wordmark">obsidian-demo-recorder</span>
    <span v-if="scriptName" class="script-name">
      {{ scriptName }}<span class="sep">·</span>read-only preview
    </span>
    <span class="header-spacer" />
    <span v-if="state?.script" class="totals">
      <b>TOTAL</b> {{ secondsLabel(totalMs) }} <span v-if="dims">· {{ dims }}</span>
    </span>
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
