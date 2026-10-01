<script setup lang="ts">
import { computed } from 'vue';
import type { Clip } from '../timeline';
import { timecode } from '../timeline';

const props = defineProps<{ clip: Clip | null }>();

/**
 * Read-only inspector (plan 034): shows the selected clip's action fields.
 * Plan 035 replaces these read-only boxes with the schema form.
 */

const title = computed(() => {
  const clip = props.clip;
  if (!clip) return null;
  if (clip.action) return clip.action.type;
  return clip.kind === 'card' ? 'card' : clip.kind;
});

const context = computed(() => {
  const clip = props.clip;
  if (!clip) return null;
  const parts: string[] = [];
  if (clip.sceneIndex >= 0) parts.push(`SC ${clip.sceneIndex + 1}`);
  if (clip.actionIndex >= 0) parts.push(`ACT ${clip.actionIndex + 1}`);
  parts.push(`~${(clip.durationMs / 1000).toFixed(1)}s`);
  parts.push(timecode(clip.startMs));
  return parts;
});

/** Primitive fields of the action object, in declaration order. */
const fields = computed<Array<{ key: string; value: string }>>(() => {
  const clip = props.clip;
  if (!clip) return [];
  if (clip.action) {
    return Object.entries(clip.action)
      .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
      .map(([key, value]) => ({ key, value: String(value) }));
  }
  return [
    { key: 'label', value: clip.label },
    { key: 'starts at', value: timecode(clip.startMs) },
  ];
});
</script>

<template>
  <aside class="inspector">
    <template v-if="clip">
      <h2>
        {{ title
        }}<template v-if="clip.action && ('id' in clip.action || 'name' in clip.action)">
          —
          {{
            (clip.action as { id?: string; name?: string }).id ??
            (clip.action as { id?: string; name?: string }).name
          }}
        </template>
      </h2>
      <p class="context">
        <template v-for="(part, i) in context" :key="i">
          <span :class="{ t: i === context!.length - 1 }">{{ part }}</span>
          <template v-if="i < context!.length - 1"> · </template>
        </template>
      </p>

      <div v-for="field in fields" :key="field.key" class="field">
        <label>{{ field.key.toUpperCase() }}</label>
        <input type="text" :value="field.value" readonly disabled />
      </div>

      <p class="hint">Read-only preview — editing lands in the next iteration.</p>
    </template>
    <template v-else>
      <p class="hint" style="margin-top: 0">Nothing selected.</p>
      <p class="hint">
        Click a clip on the timeline to inspect its action. The playhead scrubs with the pointer.
      </p>
    </template>
  </aside>
</template>
