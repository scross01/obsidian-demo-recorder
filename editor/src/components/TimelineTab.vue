<script setup lang="ts">
import { computed, ref } from 'vue';
import type { VideoScript } from '../../../src/types.js';
import { buildTimeline, type Clip, timecode } from '../timeline';

const PX_PER_SEC = 106;

const props = defineProps<{
  model: VideoScript;
  playheadMs: number;
  selectedId: string | null;
}>();

const emit = defineEmits<{
  select: [clip: Clip | null];
  scrub: [ms: number];
}>();

const built = computed(() => buildTimeline(props.model));

const contentMs = computed(() => Math.max(built.value.totalMs, 4000));
const contentWidth = computed(() => (contentMs.value / 1000) * PX_PER_SEC + 24);

const ticks = computed(() => {
  const out: Array<{ s: number; left: number }> = [];
  for (let s = 0; s * 1000 <= contentMs.value; s++) {
    out.push({ s, left: s * PX_PER_SEC });
  }
  return out;
});

function clipStyle(clip: Clip): Record<string, string> {
  return {
    left: `${(clip.startMs / 1000) * PX_PER_SEC}px`,
    width: `${Math.max((clip.durationMs / 1000) * PX_PER_SEC, 36)}px`,
  };
}

function onClipClick(clip: Clip): void {
  emit('select', clip);
}

// Scrub: pointer down anywhere on the timeline body drags the playhead.
const bodyEl = ref<HTMLElement | null>(null);
let scrubbing = false;

function scrubTo(clientX: number): void {
  const el = bodyEl.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const ms = ((clientX - rect.left) / PX_PER_SEC) * 1000;
  emit('scrub', Math.max(0, Math.min(ms, contentMs.value)));
}

function onPointerDown(e: PointerEvent): void {
  scrubbing = true;
  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  scrubTo(e.clientX);
}
function onPointerMove(e: PointerEvent): void {
  if (scrubbing) scrubTo(e.clientX);
}
function onPointerUp(): void {
  scrubbing = false;
}
</script>

<template>
  <div class="timeline-scroll">
    <div class="timeline-inner" :style="{ width: `${150 + contentWidth}px` }">
      <div class="track-headers">
        <div class="headers-spacer" />
        <div v-for="track in built.tracks" :key="track.id" class="track-header">
          <div class="name">{{ track.name }}</div>
          <div class="sub">{{ track.sub }}</div>
        </div>
      </div>

      <div
        ref="bodyEl"
        class="timeline-main"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerUp"
      >
        <div class="ruler" :style="{ width: `${contentWidth}px` }">
          <div
            v-for="tick in ticks"
            :key="tick.s"
            class="ruler-tick"
            :style="{ left: `${tick.left}px` }"
          >
            {{ tick.s }}s
          </div>
        </div>

        <div
          v-for="track in built.tracks"
          :key="track.id"
          class="track-body"
          :style="{ width: `${contentWidth}px` }"
        >
          <div
            v-for="clip in track.clips"
            :key="clip.id"
            class="clip"
            :class="{
              hatched: clip.hatched,
              card: clip.kind === 'card',
              selected: clip.id === selectedId,
              clickable: true,
            }"
            :style="clipStyle(clip)"
            @click.stop="onClipClick(clip)"
          >
            <div class="glyph">{{ clip.glyph }}</div>
            <div class="label">{{ clip.label }}</div>
            <div class="dur">{{ timecode(clip.durationMs) }}</div>
          </div>
        </div>

        <div class="playhead" :style="{ left: `${(playheadMs / 1000) * PX_PER_SEC}px` }">
          <span class="flag">{{ timecode(playheadMs) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
