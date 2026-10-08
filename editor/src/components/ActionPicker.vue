<script setup lang="ts">
/**
 * The one action-type picker (plan 082 decision; plan 083). The type list is
 * derived from ACTION_GROUPS and icons from ACTION_ICONS — both
 * compiler-enforced over Action['type'], so a new action type appears here
 * automatically. Consumed by the `+ act` popover (TimelineTab) and the left
 * palette (plan 084): the rows are rendered once, never forked.
 *
 * A11y: rows are real buttons (tab focus, Enter/Space choose); the wrapper
 * forwards Escape to the host so focus can return to the trigger.
 */
import { computed } from 'vue';
import { ACTION_GROUPS } from '../../../src/editor-schema.js';
import type { Action } from '../../../src/types.js';
import { ACTION_ICONS } from '../action-icons';
import { filterGroups } from '../picker-filter';

type ActionTypeName = Action['type'];

const props = withDefaults(
  defineProps<{
    /** When true, render rows in a single column (palette mode) instead of wrapped chips. */
    stacked?: boolean;
    /** Plan 084: rows double as drag sources for the palette's drag-in.
     *  Click still chooses — dragging is never the only way to insert. */
    draggable?: boolean;
    /** Plan 086: case-insensitive substring filter on the type name.
     *  Empty groups are hidden; null/empty shows everything (unchanged). */
    filter?: string | null;
  }>(),
  { stacked: false, draggable: false, filter: null },
);

const emit = defineEmits<{
  choose: [type: ActionTypeName];
  escape: [];
}>();

function onDragStart(e: DragEvent, t: ActionTypeName): void {
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'copy';
    // The plain-text payload is the action type — the board's drop handler
    // reads it back. (Also required for Firefox to start the drag at all.)
    e.dataTransfer.setData('text/plain', t);
  }
}

const filtered = computed(() => filterGroups(props.filter, ACTION_GROUPS));

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.stopPropagation();
    e.preventDefault();
    emit('escape');
  }
}
</script>

<template>
  <div class="action-picker" :class="{ stacked }" @keydown="onKeydown">
    <div v-for="group in filtered" :key="group.group" class="picker-group">
      <p class="picker-title">{{ group.group }}</p>
      <div class="picker-types">
        <button
          v-for="t in group.types"
          :key="t"
          type="button"
          class="btn-mini picker-row"
          :title="t"
          :draggable="props.draggable || undefined"
          @click.stop="emit('choose', t)"
          @dragstart="props.draggable ? onDragStart($event, t) : undefined"
        >
          <component :is="ACTION_ICONS[t]" :size="13" :stroke-width="2" />
          <span class="picker-row-label">{{ t }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
