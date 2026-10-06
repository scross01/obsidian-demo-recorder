<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { X } from 'lucide-vue-next';
import { api, type VerifyEntry } from '../api';

/**
 * Still lightbox (plan 070): the enlarged view behind a clicked thumbnail.
 *
 * A native <dialog> gives the platform behaviours for free — Esc closes,
 * focus is trapped while open and restored to the invoker on close, and the
 * backdrop is ::backdrop rather than a hand-rolled overlay. The component
 * owns nothing but "which still is open"; StillsTab owns the open state.
 */

const props = withDefaults(
  defineProps<{
    /** The still's file name within its run, or null when closed. */
    file: string | null;
    run: string | null;
    title: string;
    meta: string;
    status: 'fresh' | 'stale' | 'missing' | null;
    /** Plan 074: when true, `file` is a recording — render a playing <video>
     *  instead of an <img>. GIFs stay images (they animate in <img> already). */
    video?: boolean;
  }>(),
  { video: false },
);

const emit = defineEmits<{ close: [] }>();

const dlg = ref<HTMLDialogElement | null>(null);

watch(
  () => props.file,
  (file) => {
    const el = dlg.value;
    if (!el) return;
    if (file && !el.open) el.showModal();
    else if (!file && el.open) el.close();
  },
);

function onClose(): void {
  // Fires for Esc and dialog.close(); the click-outside branch calls close()
  // on the element, which routes back through here too.
  emit('close');
}

// Keydown on the element (not document): no global listener to leak, and the
// browser already routes Esc here for an open modal dialog.
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    // The dialog's own Esc handling fires 'close' as well; this is the
    // explicit branch for browsers/tests that cancel first.
    if (dlg.value?.open) dlg.value.close();
  }
}

/** Click on the ::backdrop (outside the content box) closes — the standard
 *  `e.target === dialog` check, since everything inside is a child element. */
function onClick(e: MouseEvent): void {
  if (e.target === dlg.value) dlg.value?.close();
}

onBeforeUnmount(() => {
  // Leaving the tab with the lightbox open must not strand a modal dialog.
  if (dlg.value?.open) dlg.value.close();
});

const statusLabel = { fresh: 'FRESH', stale: 'STALE', missing: 'MISSING' } as const;
</script>

<template>
  <dialog ref="dlg" class="lightbox" @close="onClose" @keydown="onKeydown" @click="onClick">
    <header class="lightbox-head">
      <span class="lightbox-title mono">{{ props.title }}</span>
      <span v-if="props.status" class="badge" :class="props.status">{{
        statusLabel[props.status]
      }}</span>
      <span class="lightbox-meta mono">{{ props.meta }}</span>
      <button class="lightbox-close" title="Close (Esc)" aria-label="Close" @click="dlg?.close()">
        <X :size="14" :stroke-width="2" />
      </button>
    </header>
    <video
      v-if="props.video && props.file"
      class="lightbox-img"
      :src="api.videoUrl(props.file)"
      controls
      autoplay
      muted
    />
    <img
      v-else-if="props.file"
      :src="api.stillsUrl(props.run ?? '', props.file)"
      :alt="props.title"
      class="lightbox-img"
    />
  </dialog>
</template>
