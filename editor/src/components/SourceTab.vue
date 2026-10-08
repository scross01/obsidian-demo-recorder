<script setup lang="ts">
/**
 * Plan 092: the Script source tab — the generated `.ts` with highlighting.
 *
 * Two-layer editing: a highlighted `<pre>` sits under a transparent
 * `<textarea>` with identical font metrics, so the caret and the colors
 * line up. Apply round-trips through the server's save pipeline
 * (POST /api/source): purity analysis, the real loader, model validation —
 * the same guard rails the model save uses, which is what makes free
 * editing of the whole file (boilerplate included) safe.
 *
 * Lossy scripts are view-only: their source cannot round-trip, so there is
 * no textarea — the highlighted `<pre>` alone.
 */
import { computed, ref, watch } from 'vue';
import { api, ApiError } from '../api';
import { highlightTypeScript } from '../highlight';

const props = defineProps<{
  /** false → read-only mode (lossy script, or no store can be built). */
  editable: boolean;
  /** true → the currently loaded script is lossy (view-only banner). */
  lossy: boolean;
  /** Bumped by the parent when the file may have changed (open, save, run). */
  refreshKey: number;
}>();

const emit = defineEmits<{
  /** The apply succeeded — parent reloads the model from the server. */
  applied: [];
}>();

const loading = ref(true);
const source = ref('');
const hash = ref<string | null>(null);
const loadedSource = ref('');
const applying = ref(false);
const applyError = ref<string | null>(null);
const applyErrors = ref<string[] | null>(null);
const applyBanner = ref<string | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  try {
    const payload = await api.source();
    source.value = payload.source;
    loadedSource.value = payload.source;
    hash.value = payload.hash;
    applyError.value = null;
    applyErrors.value = null;
    applyBanner.value = null;
  } catch (e) {
    applyError.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.refreshKey,
  () => {
    void load();
  },
  { immediate: false },
);
void load();

const dirty = computed(() => !loading.value && source.value !== loadedSource.value);

const highlighted = computed(() => highlightTypeScript(source.value));

/** Two-layer scroll sync: the pre mirrors the textarea's scroll position. */
const preEl = ref<HTMLElement | null>(null);
const taEl = ref<HTMLTextAreaElement | null>(null);
function onScroll(): void {
  if (preEl.value && taEl.value) {
    preEl.value.scrollTop = taEl.value.scrollTop;
    preEl.value.scrollLeft = taEl.value.scrollLeft;
  }
}

async function apply(): Promise<void> {
  if (!dirty.value || !hash.value || applying.value) return;
  applying.value = true;
  applyError.value = null;
  applyErrors.value = null;
  applyBanner.value = null;
  try {
    const res = await api.applySource(source.value, hash.value);
    hash.value = res.hash;
    loadedSource.value = source.value;
    applyBanner.value = 'Applied — model reloaded from source.';
    emit('applied');
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      applyError.value = 'file changed on disk — reload the source and try again';
    } else if (e instanceof ApiError) {
      applyError.value = e.message;
      applyErrors.value = e.errors ?? null;
    } else {
      applyError.value = (e as Error).message;
    }
  } finally {
    applying.value = false;
  }
}

defineExpose({ load });
</script>

<template>
  <section class="source-tab">
    <div v-if="loading" class="placeholder">Loading source…</div>

    <template v-else>
      <div class="source-toolbar">
        <span class="source-hint">
          The full file is editable — Apply re-validates it through the record-time pipeline
          (imports/helpers are regenerated on every model save).
        </span>
        <span v-if="applyBanner" class="save-banner ok">{{ applyBanner }}</span>
        <span v-if="applyError" class="save-banner err">
          {{ applyError }}
          <button v-if="applyErrors" class="link" @click="applyErrors = null">dismiss</button>
        </span>
        <button
          v-if="editable && !lossy"
          class="btn primary"
          :disabled="!dirty || applying"
          :title="
            dirty ? 'Apply the edited source (re-validates on the server)' : 'No edits to apply'
          "
          @click="apply"
        >
          {{ applying ? 'Applying…' : 'Apply' }}
        </button>
      </div>

      <div v-if="applyErrors && applyErrors.length" class="validation-panel">
        <p class="validation-title">Apply refused — fix these and try again:</p>
        <ul>
          <li v-for="(err, i) in applyErrors" :key="i" class="mono">{{ err }}</li>
        </ul>
      </div>

      <div v-if="lossy" class="lossy-banner">
        <h2>Read-only source</h2>
        <p>
          This script is not round-trippable (macro-using or impure), so its source is view-only.
        </p>
      </div>

      <div class="source-editor" :class="{ 'is-lossy': lossy }">
        <pre ref="preEl" class="source-layer" aria-hidden="true" v-html="highlighted"></pre>
        <textarea
          v-if="editable && !lossy"
          ref="taEl"
          v-model="source"
          class="source-layer ta"
          spellcheck="false"
          wrap="off"
          aria-label="Script source (TypeScript)"
          @scroll="onScroll"
        ></textarea>
      </div>
    </template>
  </section>
</template>
