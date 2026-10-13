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
import { api, type CommunityIndexResult } from '../api';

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
// Plan 097: add-time validation state (inline messages + pending button).
const themeAddError = ref('');
const themeAddPending = ref(false);

// ── Community plugins (plan 097) ───────────────────────────────────
// setup.plugins (plan 095): community-install strings (id or name) or local
// `{ id, sourceDir?, enabled? }` objects staged into the vault before the
// script runs. The add-time check is a THIN index lookup (canonical id on
// match, "unverified" when the index is unreachable) — the recorder owns
// resolution policy (src/vault.ts), so client and recorder cannot disagree.
const communityPlugins = computed<
  Array<string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }>
>(() => {
  void props.version;
  if (props.store) return props.store.pluginEntries();
  const setup = props.model.setup as Record<string, unknown> | undefined;
  return (
    (setup?.plugins as
      | Array<string | { id: string; sourceDir?: string; enabled?: boolean; version?: string }>
      | undefined) ?? []
  );
});
const newCommunityId = ref('');
const newCommunitySourceDir = ref('');
const communityAddMsg = ref('');
const communityAddError = ref('');
const communityAddPending = ref(false);
const addedCommunityId = ref<string | null>(null);

/**
 * Add a community plugin with the plan-097 add-time check: match id OR name
 * (ci) against Obsidian's index and store the CANONICAL id; no match → inline
 * error (nothing added); index unreachable → add "unverified"; a folder
 * skips the index (local build — validity is record-time, plan 095).
 */
async function addCommunityPlugin(): Promise<void> {
  const idOrName = newCommunityId.value.trim();
  const sourceDir = newCommunitySourceDir.value.trim();
  if (!idOrName || communityAddPending.value) return;
  communityAddError.value = '';
  communityAddMsg.value = '';
  addedCommunityId.value = null;
  if (sourceDir) {
    // Local build: no index round-trip.
    if (communityPlugins.value.some((p) => (typeof p === 'string' ? p : p.id) === idOrName)) {
      communityAddError.value = `"${idOrName}" is already in the list`;
      return;
    }
    props.store?.addPluginEntry({ id: idOrName, sourceDir });
    addedCommunityId.value = idOrName;
    newCommunityId.value = '';
    newCommunitySourceDir.value = '';
    return;
  }
  const q = idOrName.toLowerCase();
  if (communityPlugins.value.some((p) => (typeof p === 'string' ? p : p.id).toLowerCase() === q)) {
    communityAddError.value = `"${idOrName}" is already in the list`;
    return;
  }
  communityAddPending.value = true;
  try {
    const result: CommunityIndexResult = await api.communityIndex('plugins');
    if (!result.ok) {
      // Degraded (design decision 2): add with what was typed.
      props.store?.addPluginEntry(idOrName);
      addedCommunityId.value = `${idOrName} — unverified (index unreachable)`;
      newCommunityId.value = '';
      return;
    }
    const match = result.entries.find(
      (e) => String(e.id ?? '').toLowerCase() === q || String(e.name ?? '').toLowerCase() === q,
    );
    if (!match) {
      communityAddError.value = `"${idOrName}" is not in Obsidian's community plugin index (by id or name) — check the spelling, or add a local build folder below`;
      return;
    }
    const canonical = String(match.id);
    props.store?.addPluginEntry(canonical);
    addedCommunityId.value = canonical;
    communityAddMsg.value = '';
    newCommunityId.value = '';
  } finally {
    communityAddPending.value = false;
  }
}

function onCommunityToggle(i: number, enabled: boolean): void {
  // Patching enabled on a string entry promotes it to { id, enabled } (D4).
  props.store?.patchPluginEntry(i, { enabled });
}

// ── Default theme (plan 097, design decision 5) ────────────────────
// Reads/writes setup.settings.theme — the same key the raw script shows.
// Record time fails loud when it names a theme the vault does not have
// (plan 095 Step 7), so this picker stays honest.
const defaultTheme = computed(() => {
  void props.version;
  const setup = props.model.setup as Record<string, unknown> | undefined;
  const settings = setup?.settings as Record<string, unknown> | undefined;
  return typeof settings?.theme === 'string' ? settings.theme : '';
});
/** Options for the default-theme select: staged names (read-only model
 *  included — the picker must reflect whatever the script carries). */
const configuredThemeList = computed(() =>
  themeEntries.value.map((t) => (typeof t === 'string' ? t : t.name)),
);
function onDefaultTheme(e: Event): void {
  props.store?.patchSetupSetting('theme', (e.target as HTMLSelectElement).value || undefined);
}

/**
 * Add a theme with the same thin add-time check plugins get (plan 097):
 * match the typed value against the community index (name, ci) and store
 * the CANONICAL name; on an unreachable index, add anyway "unverified".
 * A local folder skips the index entirely. Folder validity stays record-time
 * (vault.ts's installTheme fails loud) — this check is guidance, not policy.
 */
async function addTheme(): Promise<void> {
  const name = newThemeName.value.trim();
  const sourceDir = newThemeSourceDir.value.trim();
  if (!name || themeAddPending.value) return;
  themeAddError.value = '';
  addedThemeId.value = null;
  if (sourceDir) {
    // Local build folder: no index round-trip.
    props.store?.addThemeEntry({ name, sourceDir });
    addedThemeId.value = name;
    newThemeName.value = '';
    newThemeSourceDir.value = '';
    return;
  }
  if (themeEntries.value.some((t) => (typeof t === 'string' ? t : t.name) === name)) {
    themeAddError.value = `"${name}" is already in the list`;
    return;
  }
  themeAddPending.value = true;
  try {
    const result = await api.communityIndex('themes');
    if (!result.ok) {
      // Degraded (design decision 2): add with what was typed.
      props.store?.addThemeEntry(name);
      addedThemeId.value = `${name} — unverified (index unreachable)`;
      newThemeName.value = '';
      return;
    }
    const q = name.toLowerCase();
    const match = result.entries.find((e) => String(e.name ?? '').toLowerCase() === q);
    if (!match) {
      themeAddError.value = `"${name}" is not in Obsidian's community theme index — check the spelling, or add a local folder below`;
      return;
    }
    const canonical = String(match.name);
    props.store?.addThemeEntry(canonical);
    addedThemeId.value = canonical;
    newThemeName.value = '';
  } finally {
    themeAddPending.value = false;
  }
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
  return (
    (setup?.themes as
      Array<string | { name: string; sourceDir?: string; version?: string }> | undefined) ?? []
  );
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
          placeholder="plugin id — Obsidian core plugin (e.g. backlinks, graph)"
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

      <h3 class="group-title">community plugins</h3>
      <p class="hint">
        Community plugins staged into the recording vault before the script runs (<span class="mono"
          >setup.plugins</span
        >). Installed from Obsidian's community index by <strong>id or name</strong> directly from
        the plugin's GitHub release; a local build folder copies instead. Setting
        <span class="mono">enabled: false</span> stages the files without enabling the plugin — pair
        it with the <span class="mono">toggle-plugin</span> action to switch it on mid-run.
      </p>
      <div v-if="communityPlugins.length === 0" class="placeholder">
        No community plugins yet — add one by id or name (e.g. dataview).
      </div>
      <div v-for="(plugin, i) in communityPlugins" :key="i" class="plugin-row">
        <template v-if="typeof plugin === 'string'">
          <label class="mono">{{ plugin }}</label>
          <span class="hint">community install</span>
        </template>
        <template v-else>
          <input
            type="text"
            class="mono"
            autocapitalize="none"
            spellcheck="false"
            placeholder="plugin id"
            :value="plugin.id"
            :disabled="readOnly"
            @change="store!.patchPluginEntry(i, { id: ($event.target as HTMLInputElement).value })"
          />
          <input
            type="text"
            class="mono"
            autocapitalize="none"
            spellcheck="false"
            placeholder="/path/to/plugin/build"
            :value="plugin.sourceDir ?? ''"
            :disabled="readOnly"
            @change="
              store!.patchPluginEntry(i, {
                sourceDir: ($event.target as HTMLInputElement).value || undefined,
              })
            "
          />
          <input
            type="text"
            class="mono"
            autocapitalize="none"
            spellcheck="false"
            placeholder="latest (e.g. 0.5.59)"
            :value="plugin.version ?? ''"
            :disabled="readOnly"
            @change="
              store!.patchPluginEntry(i, {
                version: ($event.target as HTMLInputElement).value || undefined,
              })
            "
          />
          <span class="plugin-toggle">
            <input
              type="checkbox"
              :checked="plugin.enabled !== false"
              :disabled="readOnly"
              @change="onCommunityToggle(i, ($event.target as HTMLInputElement).checked)"
            />
            {{ plugin.enabled !== false ? 'enabled' : 'disabled' }}
          </span>
        </template>
        <span v-if="typeof plugin === 'string'" class="plugin-toggle">
          <input
            type="checkbox"
            checked
            :disabled="readOnly"
            @change="onCommunityToggle(i, ($event.target as HTMLInputElement).checked)"
          />
          enabled
        </span>
        <button
          v-if="!readOnly"
          class="btn-mini danger"
          title="Remove this plugin"
          @click="store!.removePluginEntry(i)"
        >
          ×
        </button>
      </div>
      <div v-if="!readOnly" class="plugin-add">
        <input
          v-model="newCommunityId"
          type="text"
          class="mono"
          autocapitalize="none"
          spellcheck="false"
          inputmode="text"
          placeholder="plugin id or name (e.g. dataview)"
          @keydown.enter="addCommunityPlugin"
        />
        <input
          v-model="newCommunitySourceDir"
          type="text"
          class="mono"
          autocapitalize="none"
          spellcheck="false"
          inputmode="text"
          placeholder="local build folder with main.js + manifest.json (optional)"
          @keydown.enter="addCommunityPlugin"
        />
        <button class="btn" :disabled="communityAddPending" @click="addCommunityPlugin">
          {{ communityAddPending ? 'checking…' : '+ add plugin' }}
        </button>
        <p v-if="addedCommunityId" class="plugin-add-msg">
          Added: <span class="mono">{{ addedCommunityId }}</span>
        </p>
        <p v-if="communityAddError" class="plugin-add-msg err">{{ communityAddError }}</p>
      </div>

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
            :value="theme.sourceDir ?? ''"
            :disabled="readOnly"
            @change="
              store!.patchThemeEntry(i, { sourceDir: ($event.target as HTMLInputElement).value })
            "
          />
          <input
            type="text"
            class="mono"
            autocapitalize="none"
            spellcheck="false"
            placeholder="latest (e.g. 7.5)"
            :value="theme.version ?? ''"
            :disabled="readOnly"
            @change="
              store!.patchThemeEntry(i, {
                version: ($event.target as HTMLInputElement).value || undefined,
              })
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
          placeholder="theme name (e.g. minimal, muse)"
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
        <button class="btn" :disabled="themeAddPending" @click="addTheme">
          {{ themeAddPending ? 'checking…' : '+ add theme' }}
        </button>
        <p v-if="addedThemeId" class="theme-add-msg">
          Added: <span class="mono">{{ addedThemeId }}</span>
        </p>
        <p v-if="themeAddError" class="plugin-add-msg err">{{ themeAddError }}</p>
      </div>
      <p v-if="themeEntries.length === 0 && readOnly" class="placeholder">
        No themes configured in this script.
      </p>

      <!-- Plan 097 (design decision 5): the default theme at startup — the
           same setup.settings.theme key the raw script shows. Record time
           fails loud if it names a theme the vault does not have (plan 095). -->
      <div class="default-theme-row">
        <label for="default-theme-select">default theme at startup</label>
        <select
          id="default-theme-select"
          :value="defaultTheme"
          :disabled="readOnly"
          @change="onDefaultTheme"
        >
          <option value="">(Obsidian default)</option>
          <option v-for="name in configuredThemeList" :key="name" :value="name">{{ name }}</option>
        </select>
        <p class="hint">
          Written as <span class="mono">setup.settings.theme</span> in the script. Record time fails
          loud if it names a theme that is not staged above.
        </p>
      </div>
    </div>
  </div>
</template>
