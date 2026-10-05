<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, FileWarning, Repeat } from 'lucide-vue-next';
import { timecode } from '../timeline';
import type { SyncMap, SyncStatus } from '../sync';

/**
 * Review player (plan 061): the recorded video pinned above the board, with
 * one shared playhead. Native <video controls> carry the transport — free
 * keyboard access, focus rings, full-screen and volume — and the strip below
 * carries only what native controls cannot do: pick a take, see whether the
 * timing is measured or estimated, and step action by action.
 *
 * Native controls also cover the v1 decision to defer a custom keyboard
 * transport: focusing the player gives arrow keys and space for free.
 */

const props = defineProps<{
  src: string;
  fileName: string;
  takes: Array<{ file: string; kind: string; bytes: number; mtime: string }>;
  sync: SyncMap | null;
  status: SyncStatus | 'none';
  durationMs: number;
  running: boolean;
}>();

const emit = defineEmits<{
  time: [ms: number];
  duration: [ms: number];
  seek: [ms: number];
  step: [dir: 1 | -1];
  pick: [file: string];
  record: [];
}>();

const video = ref<HTMLVideoElement | null>(null);
const error = ref<string | null>(null);
const follow = ref(true);

/**
 * No seek-feedback guard is needed here, and that is deliberate: time only
 * ever flows video → board. A seek is always user-initiated (a clip click, a
 * scrub, an action step) and sets the board's playhead itself, so the
 * `timeupdate` that follows just confirms the position we asked for.
 */

const statusLabel: Record<SyncStatus | 'none', string> = {
  exact: 'exact timing',
  estimated: 'estimated',
  drift: 'timing drift',
  diverged: 'script changed',
  none: 'nothing recorded',
};

/** Computed, not a literal — the drift figure is only known after the video's
 *  metadata loads, so a plain object here would freeze the pre-load value. */
const statusHint = computed<Record<SyncStatus | 'none', string>>(() => {
  // Name the cause when we know it: a gap the recorder admitted to dropping is
  // a different problem from an unexplained one, and "off by 1.2s" with no
  // reason is the kind of number people learn to ignore.
  const clamp = props.sync?.clampLostMs ?? 0;
  const drift = props.sync?.driftMs ?? 0;
  return {
    exact: 'Clip times come from this recording (timeline.json).',
    estimated: 'No timing sidecar for this recording, so clip positions are the board’s estimates.',
    drift:
      clamp > 0
        ? `The sidecar and the video disagree by ${drift}ms. ${clamp}ms of that is time the recorder could not catch up on after a stall — frames it chose not to replay — so the video does not contain everything the capture measured.`
        : `The sidecar and the video disagree by ${drift}ms — clip times may be off.`,
    diverged: 'The script changed since this recording — clip times may be off.',
    none: 'No recording yet — record one to review it.',
  };
});

const isDrifting = computed(() => props.status === 'drift' || props.status === 'diverged');

/** requestVideoFrameCallback gives a real per-frame playhead; timeupdate is
 *  ~4Hz and reads as a stutter. rAF is the portable fallback. */
let rafHandle = 0;
function pump(): void {
  const el = video.value;
  if (!el) return;
  emit('time', el.currentTime * 1000);
  rafHandle = requestAnimationFrame(pump);
}

function startPump(): void {
  if (rafHandle) return;
  rafHandle = requestAnimationFrame(pump);
}
function stopPump(): void {
  if (rafHandle) cancelAnimationFrame(rafHandle);
  rafHandle = 0;
}

watch(
  () => props.src,
  () => {
    error.value = null;
    stopPump();
  },
);

onBeforeUnmount(stopPump);

function onLoadedMetadata(): void {
  // Metadata gives the video's REAL duration — the sidecar's captureMs is what
  // we expect it to be, and comparing the two is the drift check. The parent
  // owns the sync map, so it reads the duration off the element.
  emit('duration', (video.value?.duration ?? 0) * 1000);
  startPump();
}

function onTimeUpdate(): void {
  const el = video.value;
  if (!el) return;
  emit('time', el.currentTime * 1000);
}

/** Board → video. */
function seekTo(ms: number): void {
  const el = video.value;
  if (!el) return;
  el.currentTime = Math.max(0, ms) / 1000;
}

function onError(): void {
  error.value =
    'This recording could not be played in the browser. The file is served with HTTP range ' +
    'support; if it still fails the codec may not be supported here, or the file is unreadable.';
  stopPump();
}

function step(dir: 1 | -1): void {
  const el = video.value;
  if (!el || !props.sync) return;
  const target = props.sync.step(dir, el.currentTime * 1000);
  if (target !== null) seekTo(target);
}

function toggleFollow(): void {
  follow.value = !follow.value;
}

// Exposed so App.vue can seek without owning the <video> element.
defineExpose({ seekTo, videoEl: video });
</script>

<template>
  <div class="review-player">
    <div v-if="!src" class="review-empty">
      <p class="review-empty-title">No recording to review</p>
      <p class="review-empty-hint">
        Nothing in this script's output directory yet. Record it, then come back.
      </p>
      <button class="btn-record" :disabled="props.running" @click="emit('record')">
        <span class="dot" /> {{ props.running ? 'RECORDING' : 'RECORD' }}
      </button>
    </div>

    <template v-else>
      <video
        ref="video"
        :src="src"
        class="review-video"
        controls
        muted
        playsinline
        preload="metadata"
        @loadedmetadata="onLoadedMetadata"
        @timeupdate="onTimeUpdate"
        @error="onError"
      />

      <div class="review-strip">
        <select
          v-if="props.takes.length > 1"
          class="review-take"
          :value="props.fileName"
          title="Choose which recording to review"
          @change="emit('pick', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="t in props.takes" :key="t.file" :value="t.file">
            {{ t.file }}
          </option>
        </select>
        <span v-else class="review-take is-single" :title="props.fileName">
          {{ props.fileName }}
        </span>

        <span class="review-chip" :class="{ warn: isDrifting }" :title="statusHint[props.status]">
          {{ statusLabel[props.status] }}
        </span>

        <span class="review-time mono">
          {{ timecode(props.durationMs > 0 ? props.durationMs : 0) }}
        </span>

        <span class="review-spacer" />

        <button class="review-btn" title="Previous action ([)" @click="emit('step', -1)">
          <ChevronLeft :size="14" :stroke-width="2" />
        </button>
        <button class="review-btn" title="Next action (])" @click="emit('step', 1)">
          <ChevronRight :size="14" :stroke-width="2" />
        </button>
        <button
          class="review-btn"
          :class="{ on: follow }"
          title="Keep the board's playhead on the video as it plays"
          @click="toggleFollow"
        >
          <Repeat :size="14" :stroke-width="2" />
        </button>
      </div>

      <p v-if="error" class="review-error">
        <FileWarning :size="14" :stroke-width="2" /> {{ error }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.review-player {
  flex: 0 0 auto;
  background: var(--ground);
  border-bottom: 1px solid var(--hairline);
}

.review-video {
  display: block;
  width: 100%;
  max-height: 46vh;
  background: #000;
}

.review-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border-top: 1px solid var(--hairline);
}

.review-take {
  max-width: 260px;
}

.review-take.is-single {
  font-family: var(--mono);
  font-size: 11.5px;
  color: var(--ink-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-chip {
  font-family: var(--mono);
  font-size: 10.5px;
  letter-spacing: 0.04em;
  color: var(--ink-dim);
  border: 1px solid var(--hairline);
  border-radius: 4px;
  padding: 2px 7px;
}

.review-chip.warn {
  color: var(--amber);
  border-color: rgba(245, 197, 24, 0.35);
}

.review-time {
  font-size: 11.5px;
  color: var(--ink-faint);
}

.review-spacer {
  flex: 1;
}

.review-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 24px;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  color: var(--ink-dim);
}

.review-btn:hover {
  color: var(--ink);
  border-color: rgba(255, 255, 255, 0.2);
}

.review-btn.on {
  color: var(--amber);
  border-color: rgba(245, 197, 24, 0.4);
}

.review-empty {
  padding: 18px 20px;
}

.review-empty-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 600;
}

.review-empty-hint {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--ink-dim);
}

.review-error {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  padding: 7px 12px;
  font-size: 11.5px;
  color: var(--amber);
  border-top: 1px solid var(--hairline);
}
</style>
