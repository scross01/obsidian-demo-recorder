<script setup lang="ts">
/**
 * Measurement lane (plan 063) — the recorded program drawn under the ruler.
 *
 * Deliberately thin. Every number here comes from `../regions`, which is
 * where the geometry lives and where it is tested; this file positions boxes
 * and nothing else. Two bands: labelled regions (cards, scenes, and the
 * measured dead time between them) over one tick per action, with the
 * playhead drawn across both.
 */
import { computed } from 'vue';
import {
  DRIFT_TICK_MS,
  PX_PER_SEC,
  actionMarkTooltip,
  gapLabel,
  px,
  type ActionMark,
  type Region,
} from '../regions';
import type { SyncStatus } from '../sync';

// Plan 072: the lane draws on the same axis as the rows, so it takes the
// board's zoom; the default keeps the base scale for any future caller.
const props = withDefaults(
  defineProps<{
    regions: Region[];
    actionMarks: ActionMark[];
    widthPx: number;
    playheadMs: number;
    status: SyncStatus;
    pxPerSec?: number;
  }>(),
  { pxPerSec: PX_PER_SEC },
);

const emit = defineEmits<{ seek: [ms: number] }>();

function boxStyle(region: Region): Record<string, string> {
  return {
    left: `${px(region.startMs, props.pxPerSec)}px`,
    // A 2px floor keeps a sliver visible and clickable instead of invisible.
    width: `${Math.max(px(region.endMs - region.startMs, props.pxPerSec), 2)}px`,
  };
}

function text(region: Region): string {
  return region.kind === 'gap' ? gapLabel(region) : region.label;
}

/**
 * The one region the playhead is inside. A scene and its tail gap overlap by
 * design, so a non-gap span wins: the playhead should read "SC 2", not the
 * dead time at the end of it.
 */
const liveId = computed<string | null>(() => {
  let any: string | null = null;
  for (const r of props.regions) {
    if (props.playheadMs < r.startMs || props.playheadMs >= r.endMs) continue;
    any = r.id;
    if (r.kind !== 'gap') return r.id;
  }
  return any;
});

const drifted = (mark: ActionMark): boolean => Math.abs(mark.driftMs) > DRIFT_TICK_MS;
</script>

<template>
  <!-- The lane owns its pointer: scrubbing starts on the rows, not here, so a
       click on a region seeks once instead of scrubbing then seeking. -->
  <div
    class="measure-lane"
    :class="{ 'is-diverged': status === 'diverged' }"
    :style="{ width: `${widthPx}px` }"
    @pointerdown.stop
  >
    <div class="lane-regions">
      <div
        v-for="region in regions"
        :key="region.id"
        class="lane-region"
        :class="[`is-${region.kind}`, { 'is-live': region.id === liveId }]"
        :style="boxStyle(region)"
        :title="text(region)"
        @click.stop="emit('seek', region.startMs)"
      >
        <span class="lane-region-label" :class="{ mono: region.kind === 'gap' }">{{
          text(region)
        }}</span>
      </div>
    </div>

    <div class="lane-ticks">
      <button
        v-for="mark in actionMarks"
        :key="`${mark.sceneIndex}:${mark.actionIndex}`"
        class="lane-tick"
        :class="{ 'is-drifted': drifted(mark) }"
        :style="{ left: `${px(mark.startMs, props.pxPerSec)}px` }"
        :title="actionMarkTooltip(mark)"
        :aria-label="actionMarkTooltip(mark)"
        @click.stop="emit('seek', mark.startMs)"
      />
    </div>

    <div class="lane-playhead" :style="{ left: `${px(playheadMs, props.pxPerSec)}px` }" />
  </div>
</template>
