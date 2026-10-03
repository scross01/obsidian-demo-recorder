<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { ArrowUp, File, FileCode, Folder } from 'lucide-vue-next';
import { api, ApiError, type BrowseResult, type RecentEntry } from '../api';

/**
 * Open screen (plan 037): what a script-less `editor` launch shows. Three
 * ways forward — Recents, Browse (one directory level, read-only), New script
 * (starter template). All land on the existing timeline UI once a script
 * loads (App.vue re-fetches state on `opened`).
 */
const props = defineProps<{ recents: RecentEntry[] }>();
const emit = defineEmits<{ opened: [] }>();

// ── Open (recents + browse rows share it) ────────────────────────────────
const openingPath = ref<string | null>(null);
const openError = ref<string | null>(null);

async function open(path: string): Promise<void> {
  if (openingPath.value) return;
  openingPath.value = path;
  openError.value = null;
  try {
    await api.open(path);
    emit('opened');
  } catch (e) {
    openError.value = e instanceof ApiError ? e.message : (e as Error).message;
  } finally {
    openingPath.value = null;
  }
}

// ── Browse ───────────────────────────────────────────────────────────────
const browse = ref<BrowseResult | null>(null);
const browseError = ref<string | null>(null);

async function cd(dir?: string): Promise<void> {
  browseError.value = null;
  try {
    browse.value = await api.browse(dir);
  } catch (e) {
    browseError.value = (e as Error).message;
  }
}
onMounted(() => void cd());

/** Clickable breadcrumb segments for the current directory. */
const crumbs = computed(() => {
  const dir = browse.value?.dir ?? '';
  const parts = dir.split('/').filter(Boolean);
  return parts.map((p, i) => ({ name: p, path: '/' + parts.slice(0, i + 1).join('/') }));
});

// ── New script ───────────────────────────────────────────────────────────
// The plan-030 kebab rule (mirrors STILL_ID_RE in the server validation).
const SCRIPT_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const newDir = ref('');
const newDirTouched = ref(false);
const newId = ref('');
const newError = ref<string | null>(null);
const creating = ref(false);

// Prefill from the browse location until the user types their own.
watch(
  () => browse.value?.dir,
  (dir) => {
    if (dir && !newDirTouched.value) newDir.value = dir;
  },
);

const idError = computed(() => {
  const id = newId.value.trim();
  if (!id) return null;
  return SCRIPT_ID_RE.test(id) ? null : 'kebab-case only: lowercase letters, digits, single dashes';
});

async function create(): Promise<void> {
  if (idError.value || !newDir.value.trim() || !newId.value.trim() || creating.value) return;
  creating.value = true;
  newError.value = null;
  try {
    await api.newScript(newDir.value.trim(), newId.value.trim());
    emit('opened');
  } catch (e) {
    newError.value = e instanceof ApiError ? e.message : (e as Error).message;
  } finally {
    creating.value = false;
  }
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(iso).toLocaleDateString();
}
</script>

<template>
  <div class="open-screen">
    <p v-if="openError" class="open-error">{{ openError }}</p>
    <div class="open-columns">
      <section class="open-panel">
        <h2>Recents</h2>
        <p v-if="!props.recents.length" class="empty">No recent scripts yet.</p>
        <ul v-else class="open-list">
          <li v-for="r in props.recents" :key="r.path">
            <button
              class="recent-row"
              :disabled="openingPath !== null"
              title="Open this script"
              @click="open(r.path)"
            >
              <span class="mono path">{{ r.path }}</span>
              <span class="when">{{ relativeTime(r.openedAt) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <section class="open-panel">
        <h2>Browse</h2>
        <div class="crumbs">
          <button
            v-if="browse?.parent"
            class="crumb up"
            title="Parent directory"
            @click="cd(browse.parent)"
          >
            <ArrowUp :size="12" :stroke-width="2" />
            up
          </button>
          <template v-for="(c, i) in crumbs" :key="c.path">
            <span v-if="i" class="crumb-sep">/</span>
            <button class="crumb" :class="{ current: i === crumbs.length - 1 }" @click="cd(c.path)">
              {{ c.name }}
            </button>
          </template>
        </div>
        <p v-if="browseError" class="empty err">{{ browseError }}</p>
        <p v-else-if="!browse" class="empty">loading…</p>
        <ul v-else class="open-list">
          <li v-for="e in browse.entries" :key="e.path">
            <button v-if="e.isDir" class="entry dir" @click="cd(e.path)">
              <span class="glyph"><Folder :size="12" :stroke-width="2" /></span>
              <span class="name">{{ e.name }}</span>
            </button>
            <span v-else-if="!e.isScript" class="entry inert">
              <span class="glyph"><File :size="12" :stroke-width="2" /></span>
              <span class="name">{{ e.name }}</span>
            </span>
            <span v-else class="entry script">
              <span class="glyph"><FileCode :size="12" :stroke-width="2" /></span>
              <span class="mono name">{{ e.name }}</span>
              <button class="open-btn" :disabled="openingPath !== null" @click="open(e.path)">
                {{ openingPath === e.path ? 'OPENING…' : 'OPEN' }}
              </button>
            </span>
          </li>
          <li v-if="!browse.entries.length"><p class="empty">Empty directory.</p></li>
        </ul>
      </section>

      <section class="open-panel">
        <h2>New script</h2>
        <div class="field">
          <label>Directory</label>
          <input v-model="newDir" class="mono" spellcheck="false" @input="newDirTouched = true" />
        </div>
        <div class="field">
          <label>Script id</label>
          <input
            v-model="newId"
            class="mono"
            :class="{ 'raw-err': idError }"
            placeholder="my-demo"
            spellcheck="false"
            @keydown.enter="create"
          />
          <p v-if="idError" class="field-error">{{ idError }}</p>
        </div>
        <p v-if="newError" class="field-error">{{ newError }}</p>
        <button
          class="btn-create"
          :disabled="!!idError || !newId.trim() || !newDir.trim() || creating"
          @click="create"
        >
          {{ creating ? 'CREATING…' : 'CREATE' }}
        </button>
        <p class="hint">
          Creates <span class="mono">&lt;id&gt;.demo.ts</span> from the quick-start template.
        </p>
      </section>
    </div>
  </div>
</template>
