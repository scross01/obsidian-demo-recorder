<script setup lang="ts">
/**
 * Optional action palette left of the timeline (plan 084). Renders the SAME
 * ActionPicker rows as the `+ act` popover (plan 082 decision — one picker,
 * never a forked design). Collapsed by default; the toggle lives in the tab
 * strip (App.vue).
 *
 * Insertion paths:
 * - Click a row → append to the SELECTED scene (or scene 0) at its end.
 *   Dragging is never the only way to insert (a11y).
 * - Drag a row into a scene track → insert at the drop position. The drop
 *   decision reuses the board's own math (drop-target.ts) so the insertion
 *   rule cannot disagree with the drag preview (plan 069's one-rule promise).
 */
import { computed, ref } from 'vue';
import type { Action } from '../../../src/types.js';
import { defaultAction } from '../../../src/editor-schema.js';
import type { EditorStore } from '../store';
import ActionPicker from './ActionPicker.vue';

const props = defineProps<{
  store: EditorStore | null;
  /** Selected scene index, from App's selection (actions land here on click). */
  selectedSceneIndex: number;
  /** Make rows drag sources (plan 084 drag-in). Click-append always works too. */
  draggableRows?: boolean;
}>();

const emit = defineEmits<{
  navigate: [selection: { kind: 'action'; sceneIndex: number; actionIndex: number }];
}>();

const dragType = ref<Action['type'] | null>(null);
const dropTarget = ref<{ sceneIndex: number; index: number } | null>(null);

const targetScene = computed(() =>
  props.store
    ? Math.min(Math.max(props.selectedSceneIndex, 0), props.store.model.scenes.length - 1)
    : 0,
);

function onChoose(type: Action['type']): void {
  if (!props.store) return;
  const sceneIndex = targetScene.value;
  const index = props.store.scene(sceneIndex).actions.length;
  props.store.insertAction(sceneIndex, index, defaultAction(type));
  emit('navigate', { kind: 'action', sceneIndex, actionIndex: index });
}

// ── Drag-out → insert at the drop position ────────────────────────────────
// Native HTML5 DnD: the palette rows are draggable sources; the scene track
// bodies are the targets. The board's Sortable drags are mouse-only native
// DnD too, so both worlds coexist (Sortable ignores foreign sources because
// the groups differ; a palette drag never enters a Sortable group).

function onDragStart(e: DragEvent, type: Action['type']): void {
  dragType.value = type;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', type); // required for Firefox to start a drag
  }
}

function onDragEnd(): void {
  dragType.value = null;
  dropTarget.value = null;
}

function trackIndexFromEvent(target: EventTarget | null): number | null {
  const el = (target as HTMLElement | null)?.closest?.('[data-scene-index]');
  if (!el) return null;
  const i = Number((el as HTMLElement).dataset.sceneIndex);
  return Number.isNaN(i) ? null : i;
}

/** Insertion index from the pointer X, in MODEL space (plan 081's lesson):
 *  count the action clips whose centre lies left of the pointer; overlays
 *  (non-action clips) translate through their data-action-index. */
function insertionIndex(trackEl: HTMLElement, x: number): number {
  const slots = Array.from(trackEl.querySelectorAll<HTMLElement>('.clip.is-action')).map((el) => {
    const r = el.getBoundingClientRect();
    return { m: Number(el.dataset.actionIndex), centre: r.left + r.width / 2 };
  });
  let n = 0;
  for (const s of slots) if (s.centre < x) n++;
  return n === 0 ? 0 : slots[n - 1]!.m + 1;
}

function onTrackDragOver(e: DragEvent): void {
  if (!dragType.value) return; // not a palette drag (a Sortable drag has no dataTransfer types we set)
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  const sceneIndex = trackIndexFromEvent(e.target);
  if (sceneIndex === null) {
    dropTarget.value = null;
    return;
  }
  const trackEl = (e.target as HTMLElement).closest('.track-body');
  if (!trackEl) return;
  dropTarget.value = { sceneIndex, index: insertionIndex(trackEl as HTMLElement, e.clientX) };
}

function onTrackDragLeave(e: DragEvent): void {
  if (!dropTarget.value) return;
  const sceneIndex = trackIndexFromEvent(e.target);
  if (sceneIndex === dropTarget.value.sceneIndex) dropTarget.value = null;
}

function onTrackDrop(e: DragEvent): void {
  const type = dragType.value;
  const target = dropTarget.value;
  onDragEnd();
  if (!type || !target || !props.store) return; // dropped nowhere valid: no-op, no state change
  const action = defaultAction(type);
  props.store.insertAction(
    target.sceneIndex,
    Math.min(target.index, props.store.scene(target.sceneIndex).actions.length),
    action,
  );
  emit('navigate', { kind: 'action', sceneIndex: target.sceneIndex, actionIndex: target.index });
}

defineExpose({ onTrackDragOver, onTrackDragLeave, onTrackDrop });
</script>

<template>
  <aside class="action-palette" aria-label="Action palette">
    <p class="palette-title">ACTIONS</p>
    <p class="palette-hint">click appends · drag onto a track inserts</p>
    <div
      class="palette-scroll"
      @dragover="onTrackDragOver"
      @dragleave="onTrackDragLeave"
      @drop="onTrackDrop"
    >
      <ActionPicker stacked :draggable="props.draggableRows" @choose="onChoose" />
    </div>
  </aside>
</template>
