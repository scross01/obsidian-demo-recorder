<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, SkipBack, SkipForward } from 'lucide-vue-next';
import { timecode } from '../timeline';

const props = defineProps<{
  playheadMs: number;
  totalMs: number;
  running: boolean;
}>();

const emit = defineEmits<{
  scrub: [ms: number];
  record: [];
  preview: [];
}>();

const timecodeLabel = computed(() => `${timecode(props.playheadMs)} / ${timecode(props.totalMs)}`);
</script>

<template>
  <div class="transport">
    <button class="skip" title="To start" aria-label="To start" @click="emit('scrub', 0)">
      <SkipBack :size="14" :stroke-width="2" />
    </button>
    <button
      class="skip"
      title="Scrub: drag on the timeline"
      aria-label="Back 1 second"
      @click="emit('scrub', Math.max(0, props.playheadMs - 1000))"
    >
      <ChevronLeft :size="14" :stroke-width="2" />
    </button>
    <button class="skip" title="To end" aria-label="To end" @click="emit('scrub', props.totalMs)">
      <SkipForward :size="14" :stroke-width="2" />
    </button>
    <button
      class="btn-preview"
      :disabled="props.running"
      title="Preview this script — runs against real Obsidian with cursor, overlays, and cards, but no capture"
      @click="emit('preview')"
    >
      PREVIEW
    </button>
    <button
      class="btn-record"
      :class="{ recording: props.running }"
      :disabled="props.running"
      @click="emit('record')"
    >
      <span class="dot" /> {{ props.running ? 'RECORDING' : 'RECORD' }}
    </button>
    <span class="timecode">{{ timecodeLabel }}</span>
  </div>
</template>
