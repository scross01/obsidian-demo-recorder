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
import { computed, ref } from 'vue';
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

/** Plan 078: core plugins configure the same temporary vault as the files
 *  above, so they live here. Root-level map only; setup.corePlugins wins at
 *  record time (record.ts mergeScriptContext) and is shown read-only. */
const pluginEntries = computed(() => {
  void props.version;
  if (props.store) return props.store.corePluginEntries();
  const map = props.model.corePlugins as Record<string, boolean> | undefined;
  return map
    ? Object.keys(map)
        .sort()
        .map((id) => ({ id, enabled: !!map[id] }))
    : [];
});
const setupCorePlugins = computed(() => {
  const setup = props.model.setup as Record<string, unknown> | undefined;
  return setup?.corePlugins as Record<string, boolean> | undefined;
});
const newPluginId = ref('');
const addedPluginId = ref<string | null>(null);

// ── Themes (plan 087) ──────────────────────────────────────────────────
// setup.themes (plan 085): community-install strings or local theme folders
// copied into .obsidian/themes/ pre-launch. Local folder validation (the
// sourceDir exists, contains theme.css) stays record-time — vault.ts's
// installTheme fails loud on a bad folder.
const newThemeName = ref('');
const newThemeSourceDir = ref('');
const addedThemeId = ref<string | null>(null);

function addTheme(): void {
  const name = newThemeName.value.trim();
  const sourceDir = newThemeSourceDir.value.trim();
  if (!name) return;
  // Name only → a community-install string (plan 085); with a folder → a
  // local { name, sourceDir } copy. A bare name previously did nothing,
  // which read as a dead button.
  props.store?.addThemeEntry(sourceDir ? { name, sourceDir } : name);
  newThemeName.value = '';
  newThemeSourceDir.value = '';
}
function addPlugin(): void {
  const id = newPluginId.value.trim();
  if (!id || !/^[a-z0-9-]+$/.test(id)) return;
  if (pluginEntries.value.some((e) => e.id === id)) return;
  props.store?.patchCorePlugin(id, true);
  addedPluginId.value = id;
  newPluginId.value = '';
  setTimeout(() => {
    addedPluginId.value = '';
  }, 2200);
}
function onToggle(id: string, enabled: boolean): void {
  props.store?.patchCorePlugin(id, enabled);
}

const themeEntries = computed(() => {
  void props.version;
  if (props.store) return props.store.themeEntries();
  const setup = props.model.setup as Record<string, unknown> | undefined;
  return (setup?.themes as Array<string | { name: string; sourceDir: string }> | undefined) ?? [];
});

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

      <h3 class="group-title">core plugins</h3>
      <p class="hint">
        Obsidian core plugins for the recording's vault. Unlisted plugins keep Obsidian's default
        (enabled). The recorder writes <span class="mono">core-plugins.json</span> with
        <span class="mono">sync: false</span> unless you override it here.
      </p>
      <div v-for="entry in pluginEntries" :key="entry.id" class="plugin-row">
        <label class="mono">{{ entry.id }}</label>
        <span class="plugin-toggle">
          <input
            type="checkbox"
            :checked="entry.enabled"
            :disabled="readOnly"
            @change="onToggle(entry.id, ($event.target as HTMLInputElement).checked)"
          />
          {{ entry.enabled ? 'enabled' : 'disabled' }}
        </span>
        <button
          v-if="!readOnly"
          class="btn-mini danger"
          title="Remove this override"
          @click="store!.removeCorePlugin(entry.id)"
        >
          ×
        </button>
      </div>
      <div v-if="!readOnly" class="plugin-add">
        <input
          v-model="newPluginId"
          type="text"
          class="mono"
          autocapitalize="none"
          spellcheck="false"
          inputmode="text"
          placeholder="plugin id (e.g. backlinks, graph — lowercase IDs match Obsidian's community index)"
          @keydown.enter="addPlugin"
        />
        <button class="btn" @click="addPlugin">+ add plugin</button>
        <p v-if="addedPluginId" class="plugin-add-msg">
          Installed as: <span class="mono">{{ addedPluginId }}</span>
        </p>
      </div>
      <p v-if="setupCorePlugins" class="hint read-only-note">
        This script also sets <span class="mono">setup.corePlugins</span> (<span class="mono">{{
          Object.keys(setupCorePlugins).join(', ')
        }}</span
        >) — those values win over these at record time. Edit them in the script source.
      </p>

      <h3 class="group-title">themes</h3>
      <p class="hint">
        Themes installed into the recording's vault before the script runs (<span class="mono"
          >setup.themes</span
        >). A folder entry copies a local theme into
        <span class="mono">.obsidian/themes/&lt;name&gt;/</span> before Obsidian launches; a bare
        string installs that theme directly from its GitHub release during vault setup. The
        <span class="mono">theme</span> action's dropdown lists these names.
      </p>
      <div v-for="(theme, i) in themeEntries" :key="i" class="plugin-row">
        <template v-if="typeof theme === 'string'">
          <label class="mono">{{ theme }}</label>
          <span class="hint">community install</span>
        </template>
        <template v-else>
          <input
            type="text"
            class="mono"
            placeholder="theme name"
            :value="theme.name"
            :disabled="readOnly"
            @change="store!.patchThemeEntry(i, { name: ($event.target as HTMLInputElement).value })"
          />
          <input
            type="text"
            class="mono"
            placeholder="/path/to/theme-folder"
            :value="theme.sourceDir"
            :disabled="readOnly"
            @change="
              store!.patchThemeEntry(i, { sourceDir: ($event.target as HTMLInputElement).value })
            "
          />
        </template>
        <button
          v-if="!readOnly"
          class="btn-mini danger"
          title="Remove this theme"
          @click="store!.removeThemeEntry(i)"
        >
          ×
        </button>
      </div>
      <div v-if="!readOnly" class="plugin-add">
        <input
          v-model="newThemeName"
          type="text"
          class="mono"
          autocapitalize="none"
          spellcheck="false"
          inputmode="text"
          placeholder="theme name (e.g. minimal, muse — lowercase IDs match Obsidian's community index)"
          @keydown.enter="addTheme"
        />
        <input
          v-model="newThemeSourceDir"
          type="text"
          class="mono"
          autocapitalize="none"
          spellcheck="false"
          inputmode="text"
          placeholder="local folder with theme.css (optional — empty installs the community theme by name)"
          @keydown.enter="addTheme"
        />
        <button class="btn" @click="addTheme">+ add theme</button>
        <p v-if="addedThemeId" class="theme-add-msg">
          Installed as: <span class="mono">{{ addedThemeId }}</span>
        </p>
      </div>
      <p v-if="themeEntries.length === 0 && readOnly" class="placeholder">
        No themes configured in this script.
      </p>
    </div>
  </div>
</template>
