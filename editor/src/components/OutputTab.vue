<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { api, type MediaEntry, type RunEntry, type VerifyEntry } from '../api';
import StillLightbox from './StillLightbox.vue';

const props = defineProps<{ refreshKey: number }>();

const runs = ref<RunEntry[]>([]);
const statuses = ref<Record<string, VerifyEntry[]>>({});
const error = ref<string | null>(null);

// ── Lightbox (plan 070) ───────────────────────────────────────────────────
// A thumbnail is a *scan* surface; the enlarged view is where a still is
// actually *read*. The tab owns the open state; the component owns the modal.

interface OpenStill {
  run: string;
  file: string;
  title: string;
  meta: string;
  status: 'fresh' | 'stale' | 'missing' | null;
}
const lightbox = ref<OpenStill | null>(null);

// ── Recordings lightbox (plan 074) ───────────────────────────────────────
// Same modal, playing media: kind is inferred from the extension (the
// server's own whitelist is /\.(mp4|webm|gif)$/).

type MediaKind = 'video' | 'gif';
function mediaKind(file: string): MediaKind {
  return /\.gif$/i.test(file) ? 'gif' : 'video';
}

interface OpenMedia {
  run: string;
  file: string;
  kind: MediaKind;
  title: string;
  meta: string;
  status: 'fresh' | 'stale' | 'missing' | null;
}
const mediaLightbox = ref<OpenMedia | null>(null);

function openMedia(entry: RunEntry, m: MediaEntry): void {
  const kind = mediaKind(m.file);
  mediaLightbox.value = {
    run: entry.run,
    file: m.file,
    kind,
    title: m.file,
    meta: [
      kind === 'gif' ? 'gif' : 'recording',
      m.mtime,
      m.fromEarlierRun ? 'earlier recording' : null,
    ]
      .filter(Boolean)
      .join(' · '),
    status: null, // verify covers stills only
  };
}

type StillEntry = NonNullable<RunEntry['manifest']>['stills'] extends (infer S)[] | undefined
  ? S
  : never;

function openStill(entry: RunEntry, still: StillEntry): void {
  if (!still.file) return;
  const chips = [
    still.format,
    still.width ? `${still.width}×${still.height}` : null,
    still.density && still.density > 1 ? `${still.density}×` : null,
    still.clipSelector ?? null,
  ].filter(Boolean);
  lightbox.value = {
    run: entry.run,
    file: still.file,
    title: String(still.id ?? still.name ?? still.file),
    meta: chips.join(' · '),
    status: statusFor(entry.run, still.file),
  };
}

onMounted(refresh);
watch(() => props.refreshKey, refresh);

async function refresh(): Promise<void> {
  try {
    const body = await api.runs();
    runs.value = body.runs;
    const next: Record<string, VerifyEntry[]> = {};
    for (const entry of body.runs) {
      if (!entry.manifest?.stills?.length) continue;
      try {
        next[entry.run] = (await api.verify(entry.run)).entries;
      } catch {
        next[entry.run] = [];
      }
    }
    statuses.value = next;
    error.value = null;
  } catch (e) {
    error.value = (e as Error).message;
  }
}

defineExpose({ refresh });

function statusFor(run: string, file: string | undefined): 'fresh' | 'stale' | 'missing' | null {
  const entries = statuses.value[run];
  if (!entries || !file) return null;
  return entries.find((e) => e.file === file)?.status ?? null;
}
</script>

<template>
  <div class="stills-scroll">
    <p v-if="error" class="placeholder">{{ error }}</p>
    <p v-else-if="runs.length === 0" class="placeholder">
      No runs captured yet — press RECORD to run this script.
    </p>

    <section v-for="entry in runs" :key="entry.run" class="run-section">
      <h3>{{ entry.run }}</h3>
      <div class="meta">
        <template v-if="entry.manifest?.generatedAt">
          {{ entry.manifest.generatedAt }} · {{ entry.manifest.script?.file ?? '—' }} ·
        </template>
        {{ entry.manifest?.stills?.length ?? 0 }} stills · {{ (entry.media ?? []).length }}
        recordings
      </div>

      <!-- Plan 074: the recordings join the gallery. The <video> thumb uses
           the #t=0.5 media fragment so Chromium/Safari poster a real frame. -->
      <div v-if="(entry.media ?? []).length" class="media-grid">
        <figure v-for="m in entry.media" :key="m.file" class="media-card">
          <button
            class="lightbox-thumb"
            type="button"
            :title="`View ${m.file}`"
            @click="openMedia(entry, m)"
          >
            <video
              v-if="mediaKind(m.file) === 'video'"
              class="video-thumb"
              :src="`${api.videoUrl(m.file)}#t=0.5`"
              preload="metadata"
              muted
            />
            <img
              v-else
              class="video-thumb"
              :src="api.videoUrl(m.file)"
              :alt="m.file"
              loading="lazy"
            />
          </button>
          <div class="body">
            <div class="title">
              <span class="id">{{ m.file }}</span>
              <span v-if="m.fromEarlierRun" class="chip earlier">earlier recording</span>
            </div>
            <div class="chips">
              <span class="chip">{{ mediaKind(m.file) === 'gif' ? 'gif' : 'video' }}</span>
              <span class="chip">{{ m.mtime }}</span>
            </div>
          </div>
        </figure>
      </div>
      <p
        v-if="(entry.media ?? []).some((m) => m.fromEarlierRun)"
        class="meta"
        style="color: var(--amber)"
      >
        {{ (entry.media ?? []).filter((m) => m.fromEarlierRun).length }} media file(s) on disk are
        from an earlier recording — the most recent run did not write them
      </p>

      <div v-if="entry.manifest?.stills?.length" class="still-grid">
        <figure
          v-for="still in entry.manifest.stills"
          :key="(still.id ?? still.name) as string"
          class="still-card"
        >
          <!-- Plan 070: the thumbnail is a button that opens the enlarged view
               — a real control, keyboard-reachable, with a pressed affordance. -->
          <button
            v-if="still.file"
            class="lightbox-thumb"
            type="button"
            :title="`View ${still.id ?? still.name ?? still.file} full size`"
            @click="openStill(entry, still)"
          >
            <img
              :src="api.stillsUrl(entry.run, still.file)"
              :alt="still.id ?? still.name ?? 'still'"
              loading="lazy"
            />
          </button>
          <div class="body">
            <div class="title">
              <span class="id">{{ still.id ?? still.name ?? still.file }}</span>
              <span
                v-if="statusFor(entry.run, still.file)"
                class="badge"
                :class="statusFor(entry.run, still.file)"
              >
                {{ statusFor(entry.run, still.file)?.toUpperCase() }}
              </span>
            </div>
            <div class="chips">
              <span v-if="still.format" class="chip">{{ still.format }}</span>
              <span v-if="still.width" class="chip">{{ still.width }}×{{ still.height }}</span>
              <span v-if="still.density && still.density > 1" class="chip"
                >{{ still.density }}×</span
              >
              <span v-if="still.clipSelector" class="chip">{{ still.clipSelector }}</span>
            </div>
          </div>
        </figure>
      </div>
    </section>

    <StillLightbox
      :file="lightbox?.file ?? null"
      :run="lightbox?.run ?? null"
      :title="lightbox?.title ?? ''"
      :meta="lightbox?.meta ?? ''"
      :status="lightbox?.status ?? null"
      @close="lightbox = null"
    />

    <StillLightbox
      :file="mediaLightbox?.file ?? null"
      :run="mediaLightbox?.run ?? null"
      :title="mediaLightbox?.title ?? ''"
      :meta="mediaLightbox?.meta ?? ''"
      :status="mediaLightbox?.status ?? null"
      :video="mediaLightbox?.kind === 'video'"
      @close="mediaLightbox = null"
    />
  </div>
</template>
