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
import { ACTION_GROUPS } from '../../../src/editor-schema.js';
import type { Action } from '../../../src/types.js';
import { ACTION_ICONS } from '../action-icons';

type ActionTypeName = Action['type'];

defineProps<{
  /** When true, render rows in a single column (palette mode) instead of wrapped chips. */
  stacked?: boolean;
}>();

const emit = defineEmits<{
  choose: [type: ActionTypeName];
  escape: [];
}>();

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
    <div v-for="group in ACTION_GROUPS" :key="group.group" class="picker-group">
      <p class="picker-title">{{ group.group }}</p>
      <div class="picker-types">
        <button
          v-for="t in group.types"
          :key="t"
          type="button"
          class="btn-mini picker-row"
          :title="t"
          @click.stop="emit('choose', t)"
        >
          <component :is="ACTION_ICONS[t]" :size="13" :stroke-width="2" />
          <span class="picker-row-label">{{ t }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
