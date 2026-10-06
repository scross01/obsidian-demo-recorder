<script setup lang="ts">
/**
 * Vault setup tab (plan 075): the files written into the recording's
 * temporary vault before the script runs, promoted from the bottom of the
 * inspector's Script tab to a main tab with room to breathe.
 *
 * Markdown is kept as PLAIN TEXT by explicit decision — no preview pane, no
 * renderer; the mono textarea is the note. Every write goes through the
 * store's vault methods; with a lossy script (store null) the page is
 * read-only and reaches into the model's own data.
 */
import { computed } from 'vue';
import { X } from 'lucide-vue-next';
import type { EditorStore } from '../store';
import type { VideoScript } from '../../../src/types.js';

const props = defineProps<{
  store: EditorStore | null; // null → read-only (lossy scripts)
  model: VideoScript;
  version: number;
}>();

/** Editable: the store's live array. Read-only: the model's own data. */
const files = computed<Array<{ path: string; content: string }>>(() => {
  void props.version;
  if (props.store) return props.store.vaultFiles();
  const setup = props.model.setup as Record<string, unknown> | undefined;
  const vault = setup?.vault as Record<string, unknown> | undefined;
  return (vault?.files as Array<{ path: string; content: string }> | undefined) ?? [];
});

const readOnly = computed(() => props.store === null);

function onPath(i: number, value: string): void {
  props.store?.patchVaultFile(i, { path: value });
}
function onContent(i: number, value: string): void {
  props.store?.patchVaultFile(i, { content: value });
}
</script>

<template>
  <div class="vault-scroll">
    <div class="vault-page">
      <header class="vault-head">
        <h2>Vault setup</h2>
        <p class="hint">
          Files written into the recording's temporary vault before the script runs. Paths are
          relative to the vault root (<span class="mono">Notes/Meeting.md</span>) — directories are
          created automatically and the <span class="mono">.md</span> extension is required.
        </p>
        <p class="hint">
          Content is stored as a plain string — markdown is kept as text here; exactly what you type
          is what the note contains. Obsidian shows the file name as the H1, so start notes with
          body text.
        </p>
      </header>

      <p v-if="readOnly" class="hint read-only-note">
        Read-only preview — this script is not editable, so its vault files can only be inspected.
      </p>

      <div v-for="(file, i) in files" :key="i" class="vault-file">
        <div class="vault-file-head">
          <input
            type="text"
            class="mono"
            placeholder="Notes/Meeting.md"
            :value="file.path"
            :disabled="readOnly"
            @change="onPath(i, ($event.target as HTMLInputElement).value)"
          />
          <button
            v-if="!readOnly"
            class="btn-mini danger"
            title="Remove vault file"
            @click="store!.removeVaultFile(i)"
          >
            <X :size="12" :stroke-width="2" />
          </button>
        </div>
        <textarea
          rows="10"
          class="mono"
          placeholder="## Agenda&#10;- First item"
          :value="file.content"
          :disabled="readOnly"
          @change="onContent(i, ($event.target as HTMLTextAreaElement).value)"
        />
      </div>

      <p v-if="files.length === 0" class="placeholder">
        No vault files yet — add one to seed the vault for this script.
      </p>
      <button v-if="!readOnly" class="btn" @click="store!.addVaultFile()">+ add vault file</button>
    </div>
  </div>
</template>
