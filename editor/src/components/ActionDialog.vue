<script setup lang="ts">
/**
 * Plan 086: the searchable "insert action" modal. Replaces the `+ act`
 * popover (which clipped off-viewport when right-anchored inside a wide
 * track header) and the inspector's duplicated inline picker — both now open
 * THIS dialog, restoring plan 082's one-picker rule at the surface level:
 * the rows are still the shared ActionPicker, only the container changed.
 *
 * Backdrop click, Escape, and the header's × all close; choosing a type
 * emits `choose(type)` and closes. Focus enters the search input on open
 * and returns to the opener on close (the opener passes its element).
 */
import { nextTick, ref, watch } from 'vue';
import { X } from 'lucide-vue-next';
import type { Action } from '../../../src/types.js';
import ActionPicker from './ActionPicker.vue';

type ActionTypeName = Action['type'];

const props = defineProps<{
  /** null = closed. A string title when open ("Insert action" / "Add action"). */
  open: string | null;
}>();

const emit = defineEmits<{
  choose: [type: ActionTypeName];
  close: [];
}>();

const query = ref('');
const searchEl = ref<HTMLInputElement | null>(null);
let opener: HTMLElement | null = null;

watch(
  () => props.open,
  async (open, was) => {
    if (open && !was) {
      opener = document.activeElement as HTMLElement | null;
      query.value = '';
      await nextTick();
      searchEl.value?.focus();
    } else if (!open && was) {
      opener?.focus?.();
      opener = null;
    }
  },
);

function onBackdrop(e: MouseEvent): void {
  if (e.target === e.currentTarget) emit('close');
}
</script>

<template>
  <div v-if="props.open !== null" class="action-dialog-backdrop" @mousedown="onBackdrop">
    <div class="action-dialog" role="dialog" aria-modal="true" aria-label="Insert action">
      <div class="action-dialog-head">
        <input
          ref="searchEl"
          v-model="query"
          class="action-dialog-search"
          type="text"
          placeholder="Search actions…"
          aria-label="Filter action types"
        />
        <button class="btn-mini" title="Close (Esc)" @click="emit('close')">
          <X :size="13" :stroke-width="2" />
        </button>
      </div>
      <div class="action-dialog-body">
        <ActionPicker
          stacked
          :filter="query"
          @choose="(t) => emit('choose', t)"
          @escape="emit('close')"
        />
      </div>
    </div>
  </div>
</template>
