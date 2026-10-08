<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Sortable from 'sortablejs';
import type { Action, VideoScript } from '../../../src/types.js';
import { defaultAction } from '../../../src/editor-schema.js';
import { buildTimeline, type Clip, type Track, timecode } from '../timeline';
import { clipIcon } from '../action-icons';
import { EditorStore, RETIME_TARGETS, type Selection } from '../store';
import ActionDialog from './ActionDialog.vue';
import MeasurementLane from './MeasurementLane.vue';
import { PX_PER_SEC, tickStepSec, zoomFromWheel, type ActionMark, type Region } from '../regions';
import {
  insertionIndexAt,
  markerX,
  trackAtPoint,
  type ClipRect,
  type TrackRect,
} from '../drop-target';
import type { SyncStatus } from '../sync';

const SNAP_GRID_MS = 1000; // the toggleable 1 s grid (decision 6b)

const props = withDefaults(
  defineProps<{
    store: EditorStore | null;
    model: VideoScript;
    version: number;
    playheadMs: number;
    selectedId: string | null;
    selection: Selection;
    snap: boolean;
    /** Plan 061: the clip the video is currently on, so playback can keep it in
     *  view. null disables the follow. */
    revealClipId?: string | null;
    /** Plan 063: the recorded program, drawn under the ruler. Empty means there
     *  is nothing measured to show and the board renders exactly as before. */
    lanes?: Region[];
    actionMarks?: ActionMark[];
    /** The recording's real length, so the axis covers the lane and is not
     *  clipped. Only ever set when a lane is drawn. */
    programMs?: number;
    syncStatus?: SyncStatus;
    /** Plan 072: px per second — the board's zoom. Defaults to the base scale
     *  so every existing caller renders exactly as before. */
    pxPerSec?: number;
    /** Plan 090: `sceneIndex:actionIndex` keys of clips blocking save —
     *  outlined red until the next successful save. Empty set = no errors. */
    errorClips?: Set<string>;
  }>(),
  // No lane by default: an absent recording renders exactly as before, and
  // the template's `lanes.length` guard is then simply false.
  {
    lanes: () => [] as Region[],
    actionMarks: () => [] as ActionMark[],
    pxPerSec: PX_PER_SEC,
  },
);

const emit = defineEmits<{
  select: [clip: Clip | null];
  selectScene: [selection: Selection];
  scrub: [ms: number];
  seek: [ms: number];
  'update:pxPerSec': [value: number];
}>();

const built = computed(() => {
  void props.version; // re-render after every store mutation
  return buildTimeline(props.model);
});

// Plan 090: red outline on clips whose validation errors block save.
function isErrorClip(clip: Clip): boolean {
  if (clip.kind !== 'action') return false;
  return (props.errorClips ?? new Set<string>()).has(`${clip.sceneIndex}:${clip.actionIndex}`);
}

// The rows keep their estimated geometry (plan 063 decision 1) — but the axis
// has to be long enough to hold what was actually recorded, or the lane would
// be clipped exactly where the video is longest.
const contentMs = computed(() => Math.max(built.value.totalMs, props.programMs ?? 0, 4000));
const contentWidth = computed(() => (contentMs.value / 1000) * props.pxPerSec + 24);

const ticks = computed(() => {
  const out: Array<{ s: number; left: number }> = [];
  // Plan 072: labels re-space so they never overlap at low zoom. At the
  // default 106 px/s this stays 1 s — tickStepSec is pinned by a test.
  const step = tickStepSec(props.pxPerSec);
  for (let s = 0; s * 1000 <= contentMs.value; s += step) {
    out.push({ s, left: s * props.pxPerSec });
  }
  return out;
});

/** What the lane is claiming, in the header stub. A lane drawn from a
 *  sidecar whose script has since changed must not look authoritative. */
const laneSub = computed(() => {
  switch (props.syncStatus) {
    case 'exact':
      return 'real timing';
    case 'drift':
      return 'timing drift';
    case 'diverged':
      return 'script changed since this take';
    default:
      return 'estimated timing';
  }
});

function clipStyle(clip: Clip): Record<string, string> {
  // One axis for the whole board (plan 067): clip.startMs is already absolute
  // — buildTimeline never resets its per-scene cursor — so a scene row sits
  // where it sits in the program and the RECORDED lane above it lines up.
  return {
    left: `${(clip.startMs / 1000) * props.pxPerSec}px`,
    width: `${Math.max((clip.durationMs / 1000) * props.pxPerSec, 36)}px`,
  };
}

/** Absolute end of a row's content, in ms (its last clip's end). Used by the
 *  header's window label (plan 067) — the one remaining consumer. */
function rowEndMs(track: Track): number {
  return track.clips.reduce((max, c) => Math.max(max, c.startMs + c.durationMs), track.startMs);
}

/** The row's own extent on the program axis, for the header. "3.1–9.0s". */
function rowWindow(track: Track): string {
  const start = track.startMs / 1000;
  const end = rowEndMs(track) / 1000;
  return `${start.toFixed(1)}–${end.toFixed(1)}s`;
}

/** The scene index a track id carries, or undefined for non-scene rows. */
function trackSceneIndex(track: Track): number | undefined {
  return track.id.startsWith('scene:') ? Number(track.id.slice(6)) : undefined;
}

// ── Titles affordance (plan 073) ───────────────────────────────────────

/** True when buildTimeline emitted the Titles row (any card exists). */
const hasCardsTrack = computed(() => built.value.tracks.some((t) => t.id === 'cards'));
/** ms position for the end-card ghost: the end of the scene block. */
const scenesEndPx = computed(() => (built.value.scenesEndMs / 1000) * props.pxPerSec);
const titleCardPx = 0;
/** Only editable boards get the affordance — lossy scripts are read-only. */
const showCardGhosts = computed(() => !!props.store);

function addCard(kind: 'titleCard' | 'endCard'): void {
  props.store?.addCard(kind);
  // Plan 077: land the user on the new card's sub-tab (the maintainer's
  // "clicking the blank + title card should navigate to it").
  emit('selectScene', { kind: 'meta', card: kind }); // open the inspector on the new fields
}

function onClipClick(clip: Clip): void {
  emit('select', clip);
}

// ── Clip context menu (plan 093) ───────────────────────────────────────────
// Standard editing grammar in one gesture: cut/copy/paste-before/after/
// replace/delete, all routed through store mutations so undo/redo and the
// onChange re-render keep working. Session clipboard, not the OS one — the
// payload is an action object.
interface MenuState {
  x: number;
  y: number;
  clip: Clip;
}
const menu = ref<MenuState | null>(null);

function closeMenu(): void {
  menu.value = null;
}

function onContextMenu(e: MouseEvent, clip: Clip): void {
  if (!props.store || clip.kind !== 'action' || !clip.action) return;
  // Right-click selects what it points at (standard behavior).
  emit('select', clip);
  // Clamp against the viewport — the exact off-screen bug that killed the
  // `+ act` popover (plan 086).
  const W = 160;
  const H = 200;
  menu.value = {
    x: Math.min(e.clientX, window.innerWidth - W - 8),
    y: Math.min(e.clientY, window.innerHeight - H - 8),
    clip,
  };
}

function menuRun(op: 'cut' | 'copy' | 'before' | 'after' | 'replace' | 'delete'): void {
  const st = menu.value;
  closeMenu();
  const store = props.store;
  if (!st || !store || st.clip.kind !== 'action') return;
  const s = st.clip.sceneIndex;
  const a = st.clip.actionIndex;
  switch (op) {
    case 'cut':
      store.cutAction(s, a);
      break;
    case 'copy':
      store.copyAction(s, a);
      break;
    case 'before':
    case 'after':
    case 'replace': {
      const target = store.pasteAction(s, a, op);
      emit('selectScene', { kind: 'action', ...target });
      break;
    }
    case 'delete':
      store.deleteAction(s, a);
      break;
  }
}

// Keyboard shortcuts, registered on the board container only — never global —
// so typing in inspector fields is never hijacked.
function onBoardKeydown(e: KeyboardEvent): void {
  if (!props.store) return;
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
    return;
  }
  const sel = props.selection;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (sel?.kind === 'action') {
      e.preventDefault();
      props.store.deleteAction(sel.sceneIndex, sel.actionIndex);
    }
    return;
  }
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'c' && sel?.kind === 'action') {
    e.preventDefault();
    props.store.copyAction(sel.sceneIndex, sel.actionIndex);
  } else if (k === 'x' && sel?.kind === 'action') {
    e.preventDefault();
    props.store.cutAction(sel.sceneIndex, sel.actionIndex);
  } else if (k === 'v' && props.store.hasClipboard()) {
    // V pastes AFTER the selection (plan's binding); needs an action anchor.
    if (sel?.kind === 'action') {
      e.preventDefault();
      const target = props.store.pasteAction(sel.sceneIndex, sel.actionIndex, 'after');
      emit('selectScene', { kind: 'action', ...target });
    }
  }
}

function selectScene(sceneIndex: number): void {
  emit('selectScene', { kind: 'scene', sceneIndex });
}

// ── Sortable drag-reorder (Design decision 5) ─────────────────────────────

const headersEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
let sortables: Sortable[] = [];

/**
 * Undo Sortable's DOM move — Vue owns the DOM and re-renders from the model
 * after the store operation lands. Reinserts the item at its old index among
 * the container's draggable children.
 */
function undoSortableMove(evt: Sortable.SortableEvent, selector: string): void {
  const item = evt.item;
  // Remove the item FIRST, then snapshot the remaining draggables. Plan 081:
  // snapshotting before removal left the dragged item in the list, so
  // draggables[oldDraggableIndex] resolved one slot too far (the item itself
  // occupies oldDraggableIndex in the pre-drag order) and the restore became
  // a no-op — Sortable's mid-drag DOM order survived the undo and desynced
  // the physical node order from Vue's model order.
  item.remove();
  const draggables = Array.from(evt.from.children).filter((el) => el.matches(selector));
  // Plan 081: index among the MATCHING draggables. Sortable's `oldIndex` is
  // the raw child index (`index(target)` — no selector), so every non-draggable
  // sibling before the clip (the leading .track-window span, dead-time clips)
  // overcounts it; `moveAction` then splices the wrong slot, and a
  // splice-past-end is a silent no-op — drags of a scene's last clips did
  // nothing at all. `oldDraggableIndex` is the same position measured among
  // the draggable selector's matches, which is what both call sites mean.
  const ref = (evt.oldDraggableIndex != null ? draggables[evt.oldDraggableIndex] : null) ?? null;
  evt.from.insertBefore(item, ref);
}

/** Pointer position during an active Sortable drag (drop-decision input). */
let dragPointer: { x: number; y: number } | null = null;

// ── Drop preview (plan 069) ───────────────────────────────────────────────
// One rule, two callers: the preview and the drop both read insertionIndexAt
// and trackAtPoint, so the violet line cannot disagree with where the clip
// actually lands.
const dropPreview = ref<{ sceneIndex: number; index: number; x: number } | null>(null);
let dragItem: Element | null = null;
let cachedTracks: TrackRect[] = [];
let previewFrame = 0;

/** Measured scene rows, in document order. Rows do not move during a drag. */
function trackRects(): TrackRect[] {
  const el = bodyEl.value;
  if (!el) return [];
  return Array.from(el.querySelectorAll<HTMLElement>('.track-body[data-scene-index]')).map(
    (node) => {
      const r = node.getBoundingClientRect();
      return {
        sceneIndex: Number(node.dataset.sceneIndex),
        top: r.top,
        bottom: r.bottom,
        left: r.left,
      };
    },
  );
}

/** Measured action clips of one row, EXCLUDING the dragged element. */
function clipRects(row: HTMLElement, dragged: Element | null): ClipRect[] {
  return Array.from(row.querySelectorAll<HTMLElement>('.clip.is-action'))
    .filter((el) => el !== dragged)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });
}

function updateDropPreview(): void {
  const p = dragPointer;
  if (!p) return;
  const track = trackAtPoint(cachedTracks, p.x, p.y);
  const row =
    track === null
      ? null
      : (bodyEl.value?.querySelector<HTMLElement>(
          `.track-body[data-scene-index="${track.sceneIndex}"]`,
        ) ?? null);
  if (track === null || row === null) {
    dropPreview.value = null;
    return;
  }
  const rects = clipRects(row, dragItem);
  const index = insertionIndexAt(rects, p.x);
  dropPreview.value = { sceneIndex: track.sceneIndex, index, x: markerX(rects, index, p.x) };
}

function onDragPointerMove(e: PointerEvent): void {
  dragPointer = { x: e.clientX, y: e.clientY };
  if (previewFrame) return; // at most one recompute per frame
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0;
    updateDropPreview();
  });
}

function initSortables(): void {
  sortables.forEach((s) => s.destroy());
  sortables = [];
  if (!props.store) return;

  // Clips drag horizontally within a scene track and ACROSS scene tracks.
  // Sortable handles the drag UX, but the DROP decision is ours: Sortable
  // reverts the element to its source list when the pointer hovers empty or
  // non-draggable regions, losing cross-track intent — so onEnd computes the
  // target track and insertion index from the recorded pointer position.
  const root = bodyEl.value;
  if (root) {
    for (const track of Array.from(
      root.querySelectorAll<HTMLElement>('.track-body[data-scene-index]'),
    )) {
      sortables.push(
        new Sortable(track, {
          group: 'actions',
          animation: 120,
          draggable: '.clip.is-action',
          filter: '.retime-handle',
          preventOnFilter: false,
          onStart: (evt) => {
            dragPointer = null;
            dragItem = evt.item;
            // Rows do not move during a drag — only clips do (Sortable
            // re-parents the dragged element). Measure once, here.
            cachedTracks = trackRects();
            dropPreview.value = null;
            window.addEventListener('pointermove', onDragPointerMove);
          },
          onEnd: (evt) => {
            window.removeEventListener('pointermove', onDragPointerMove);
            // Every exit path clears the preview.
            cancelAnimationFrame(previewFrame);
            previewFrame = 0;
            dropPreview.value = null;
            dragItem = null;
            undoSortableMove(evt, '.clip.is-action');
            const fromScene = Number((evt.from as HTMLElement).dataset.sceneIndex);
            // Plan 081: everything below is in MODEL space. Sortable's indexes
            // are draggable-space, and the two diverge the moment a scene has
            // an overlay-show action — its clip (kind 'overlay') carries no
            // .is-action class, so Sortable neither drags nor counts it while
            // the model's actions array does. evt.oldIndex additionally
            // counted the non-draggable .track-window span and dead clips.
            // The dragged clip's own data-action-index is its model index.
            const fromIdx = Number((evt.item as HTMLElement).dataset.actionIndex);
            // Chrome coalesces pointermove during drags, so the recorded
            // position can be stale — the native pointerup coordinates are
            // the exact drop point. (The preview uses the coalesced stream
            // because it must be live; the drop keeps pointerup.)
            const oe = (evt as unknown as { originalEvent?: PointerEvent }).originalEvent;
            const point =
              oe && typeof oe.clientX === 'number' ? { x: oe.clientX, y: oe.clientY } : dragPointer;
            if (Number.isNaN(fromScene) || Number.isNaN(fromIdx) || !point) return;
            const to = trackAtPoint(trackRects(), point.x, point.y);
            if (to === null) return;
            const toScene = to.sceneIndex;
            const toEl = bodyEl.value?.querySelector<HTMLElement>(
              `.track-body[data-scene-index="${toScene}"]`,
            );
            if (!toEl) return;
            // Same function the live rule uses (plan 069) — in draggable
            // space, then translated: the target slot names the draggable clip
            // the item lands before, whose data-action-index is the model
            // index `m`. moveAction removes the item first, so landing before
            // m needs to = m-1 when the item sat left of m (its removal shifts
            // m left by one); otherwise to = m. Past the last draggable clip
            // means append after it.
            const toIdxDraggable = insertionIndexAt(clipRects(toEl, evt.item), point.x);
            const slots = Array.from(toEl.querySelectorAll<HTMLElement>('.clip.is-action'))
              .filter((el) => el !== evt.item)
              .map((el) => Number(el.dataset.actionIndex));
            const m =
              toIdxDraggable >= slots.length
                ? slots.length
                  ? slots[slots.length - 1]! + 1
                  : 0
                : slots[toIdxDraggable]!;
            const toIdx = m > fromIdx && fromScene === toScene ? m - 1 : m;
            if (fromScene === toScene && fromIdx === toIdx) return;
            props.store!.moveAction(
              { sceneIndex: fromScene, actionIndex: fromIdx },
              { sceneIndex: toScene, actionIndex: toIdx },
            );
          },
        }),
      );
    }
  }

  // Scenes reorder by dragging anywhere on their track header (plan 046 —
  // the grip is an affordance, not the only handle). Interactive children
  // keep their clicks: Sortable must not start a drag from a press on a
  // button.
  const headers = headersEl.value;
  if (headers) {
    sortables.push(
      new Sortable(headers, {
        group: 'scenes',
        animation: 120,
        filter: 'button, input, textarea, select',
        preventOnFilter: false,
        draggable: '.track-header[data-scene-index]',
        onEnd: (evt) => {
          const order = Array.from(headers.querySelectorAll<HTMLElement>('[data-scene-index]')).map(
            (el) => Number(el.dataset.sceneIndex),
          );
          undoSortableMove(evt, '.track-header[data-scene-index]');
          props.store!.reorderScenes(order);
        },
      }),
    );
  }
}

watch(
  () => [props.version, props.store],
  () => void nextTick(initSortables),
  { immediate: true },
);
onBeforeUnmount(() => {
  sortables.forEach((s) => s.destroy());
  sortables = [];
});

// ── Follow the playhead (plan 061) ────────────────────────────────────────

/** The scene row containing a clip, so follow-scroll can bring it into view. */
function scrollClipIntoView(clipId: string): void {
  const scroll = bodyEl.value?.closest('.timeline-scroll') as HTMLElement | null;
  const el = bodyEl.value?.querySelector<HTMLElement>(`[data-clip-id="${clipId}"]`);
  if (!scroll || !el) return;
  const top = el.offsetTop;
  const bottom = top + el.offsetHeight;
  // Only move when the clip is actually out of view — scrolling on every
  // frame of playback would make the board unusable.
  if (top < scroll.scrollTop || bottom > scroll.scrollTop + scroll.clientHeight) {
    scroll.scrollTo({
      top: Math.max(0, top - scroll.clientHeight / 3),
      behavior: 'smooth',
    });
  }
}

watch(
  () => props.revealClipId,
  (id) => {
    if (id) scrollClipIntoView(id);
  },
);

// ── Add / delete scenes and actions ───────────────────────────────────────

// Plan 086 (replacing plan 083's anchored popover, which clipped off-viewport
// when the track header was wide): `+ act` opens the shared action dialog —
// a centered modal with search, mounted once per TimelineTab instance. The
// insertion path is unchanged: defaultAction at the end of the target scene.
const dialogOpen = ref(false);
const dialogScene = ref(0);
const dialogAnchor = ref<HTMLElement | null>(null);

function openDialog(sceneIndex: number, e: MouseEvent): void {
  dialogScene.value = sceneIndex;
  dialogAnchor.value = e.currentTarget as HTMLElement;
  dialogOpen.value = true;
}

function onDialogChoose(type: Action['type']): void {
  const sceneIndex = dialogScene.value;
  dialogOpen.value = false;
  onPickerChoose(sceneIndex, type);
}

function onDialogClose(): void {
  dialogOpen.value = false;
  dialogAnchor.value?.focus();
}

function onPickerChoose(sceneIndex: number, type: Action['type']): void {
  if (!props.store) return;
  const index = props.model.scenes[sceneIndex].actions.length;
  props.store.insertAction(sceneIndex, index, defaultAction(type));
  emit('selectScene', { kind: 'action', sceneIndex, actionIndex: index });
}

// ── Palette drag-in (plan 084) ────────────────────────────────────────────
// The palette (ActionPalette.vue, left column) drags action types onto the
// board with native DnD. The drop decision reuses the board's insertion rule
// in MODEL space (plan 081's lesson: translate through data-action-index, or
// overlay clips will skew the slot).
const paletteDrop = ref<{ sceneIndex: number; index: number; x: number } | null>(null);

function paletteDragActive(e: DragEvent): boolean {
  return e.dataTransfer?.types.includes('text/plain') === true && dragItem === null;
}

function paletteSlotAt(trackEl: HTMLElement, x: number): number {
  const slots = Array.from(trackEl.querySelectorAll<HTMLElement>('.clip.is-action')).map((el) => {
    const r = el.getBoundingClientRect();
    return { m: Number(el.dataset.actionIndex), centre: r.left + r.width / 2 };
  });
  let n = 0;
  for (const s of slots) if (s.centre < x) n++;
  return n === 0 ? 0 : slots[n - 1]!.m + 1;
}

function onPaletteDragOver(e: DragEvent): void {
  if (!paletteDragActive(e) || !props.store) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  const trackEl = (e.target as HTMLElement).closest?.(
    '.track-body[data-scene-index]',
  ) as HTMLElement | null;
  if (!trackEl) {
    paletteDrop.value = null;
    return;
  }
  const sceneIndex = Number(trackEl.dataset.sceneIndex);
  paletteDrop.value = {
    sceneIndex,
    index: paletteSlotAt(trackEl, e.clientX),
    x: e.clientX - trackEl.getBoundingClientRect().left,
  };
}

function onPaletteDragLeave(e: DragEvent): void {
  if (!paletteDrop.value) return;
  const leaving = (e.target as HTMLElement).closest?.('.track-body[data-scene-index]');
  const entering = e.relatedTarget
    ? (e.relatedTarget as HTMLElement).closest?.('.track-body[data-scene-index]')
    : null;
  if (leaving && leaving !== entering) paletteDrop.value = null;
}

function onPaletteDrop(e: DragEvent): void {
  const type = e.dataTransfer?.getData('text/plain') as Action['type'] | '';
  const target = paletteDrop.value;
  paletteDrop.value = null;
  if (!type || !target || !props.store) return; // no valid target: no-op
  const action = defaultAction(type);
  const index = Math.min(target.index, props.store.scene(target.sceneIndex).actions.length);
  props.store.insertAction(target.sceneIndex, index, action);
  emit('selectScene', { kind: 'action', sceneIndex: target.sceneIndex, actionIndex: index });
}

function deleteScene(sceneIndex: number): void {
  const scene = props.model.scenes[sceneIndex];
  if (!window.confirm(`Delete scene "${scene.name}" and its ${scene.actions.length} action(s)?`)) {
    return;
  }
  props.store?.deleteScene(sceneIndex);
  emit('selectScene', null);
}

function addScene(): void {
  if (!props.store) return;
  props.store.insertScene(props.model.scenes.length, {
    id: `scene-${props.model.scenes.length + 1}`,
    name: `Scene ${props.model.scenes.length + 1}`,
    actions: [],
  });
  emit('selectScene', { kind: 'scene', sceneIndex: props.model.scenes.length - 1 });
}

// ── Retime by dragging clip edges (Design decision 6b) ────────────────────

interface RetimeDrag {
  get: () => number;
  apply: (value: number) => void;
  unit: 'ms' | 's';
  startX: number;
  startValue: number;
  live: number;
}

const retimeDrag = ref<RetimeDrag | null>(null);
const retimeReadout = ref<{ x: number; y: number } | null>(null);

/** What a clip's right edge retimes, or null for clips without a handle. */
function retimeFor(
  clip: Clip,
): { get: () => number; apply: (value: number) => void; unit: 'ms' | 's' } | null {
  const store = props.store;
  if (!store) return null;
  if (clip.kind === 'card') {
    const card = clip.id === 'card:title' ? 'titleCard' : 'endCard';
    const cfg = props.model[card];
    if (!cfg) return null;
    return {
      get: () => cfg.duration ?? 0,
      apply: (value) => store.patchMeta({ [`${card}.duration`]: value }),
      unit: 's',
    };
  }
  if (clip.kind !== 'action' || !clip.action) return null;
  const target = RETIME_TARGETS[clip.action.type];
  if (!target) return null;
  const { sceneIndex, actionIndex } = clip;
  const field = target.field as 'ms';
  return {
    get: () => {
      const action = store.action(sceneIndex, actionIndex) as unknown as Record<string, number>;
      return action[field] ?? 0;
    },
    apply: (value) => store.patchAction(sceneIndex, actionIndex, { [field]: value }),
    unit: target.unit,
  };
}

function onRetimeDown(e: PointerEvent, clip: Clip): void {
  const target = retimeFor(clip);
  if (!target) return;
  e.preventDefault();
  e.stopPropagation();
  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  const startValue = target.get();
  retimeDrag.value = { ...target, startX: e.clientX, startValue, live: startValue };
  retimeReadout.value = { x: e.clientX, y: e.clientY };
}

function onRetimeMove(e: PointerEvent): void {
  const drag = retimeDrag.value;
  if (!drag) return;
  // Plan 072: the delta converts at the CURRENT zoom — the easy one to miss.
  const deltaMs = ((e.clientX - drag.startX) / props.pxPerSec) * 1000;
  let value = drag.unit === 'ms' ? drag.startValue + deltaMs : drag.startValue + deltaMs / 1000;
  if (props.snap) {
    const grid = drag.unit === 'ms' ? SNAP_GRID_MS : 1;
    value = Math.round(value / grid) * grid;
  }
  value = Math.max(0, value);
  drag.live = value;
  retimeReadout.value = { x: e.clientX, y: e.clientY };
}

function onRetimeUp(): void {
  const drag = retimeDrag.value;
  if (!drag) return;
  const value = drag.unit === 'ms' ? Math.round(drag.live) : Math.round(drag.live * 100) / 100;
  drag.apply(value);
  retimeDrag.value = null;
  retimeReadout.value = null;
}

// Harden: the browser can revoke the gesture mid-drag — touch scroll takeover
// fires pointercancel, an unmounted handle fires lostpointercapture. Discard
// (never apply) so no stale readout or phantom retime survives the interrupt.
function onRetimeCancel(): void {
  retimeDrag.value = null;
  retimeReadout.value = null;
}

function retimeLabel(drag: RetimeDrag): string {
  return drag.unit === 'ms' ? `${Math.round(drag.live)}ms` : `${drag.live.toFixed(1)}s`;
}

/** Actions that carry a retime field show the edge handle. */
function hasRetime(clip: Clip): boolean {
  return (
    (clip.kind === 'card' && (clip.id === 'card:title' || clip.id === 'card:end')) ||
    (clip.kind === 'action' && !!clip.action && clip.action.type in RETIME_TARGETS)
  );
}

// ── Scrub: pointer down anywhere on the timeline body drags the playhead ──

function scrubTo(clientX: number): void {
  const el = bodyEl.value;
  if (!el) return;
  // One axis (plan 067): every row shares .timeline-main's left edge, so a
  // scrub anywhere on the board maps to the same program time. Clicking the
  // dead space right of a scene moves the playhead PAST that scene — which is
  // where that time actually is.
  const rect = el.getBoundingClientRect();
  const ms = ((clientX - rect.left) / props.pxPerSec) * 1000;
  emit('scrub', Math.max(0, Math.min(ms, contentMs.value)));
}

function onPointerDown(e: PointerEvent): void {
  // Clips own their pointer (Sortable, above). Interactive chrome on the
  // board — the card ghost chips — must too: with the capture active, a real
  // (hit-tested) click on a chip is retargeted to the scrub surface and the
  // button's click never fires (plan 077 defect report).
  const t = e.target as HTMLElement;
  if (t.closest('.clip') || t.closest('button')) return;
  bodyEl.value?.setPointerCapture?.(e.pointerId);
  scrubTo(e.clientX);
}
function onPointerMove(e: PointerEvent): void {
  scrubTo(e.clientX);
}
function onPointerUp(): void {}

// ── Zoom (plan 072) ───────────────────────────────────────────────────────

const rootEl = ref<HTMLElement | null>(null);
let zoomAnchoring = false; // true while a wheel zoom owns the re-scroll

/**
 * Zoom keeps the time under `anchorClientX` stable: before the scale changes
 * we record the pointer's distance from the axis origin (dx) and the time it
 * sits on, measured at `measureScale` (the OLD zoom — in the stepper path the
 * prop has already changed by the time the watcher runs, so it passes the
 * previous value); after the re-render we set scrollLeft so that same time is
 * back under the anchor. The algebra: newScrollLeft = oldScrollLeft − dx +
 * ms·newPps/1000.
 */
function zoomAnchored(nextPps: number, anchorClientX: number, measureScale: number): void {
  const scroll = rootEl.value;
  const body = bodyEl.value;
  if (!scroll || !body || nextPps === measureScale) return;
  const dx = anchorClientX - body.getBoundingClientRect().left; // old layout
  const oldScrollLeft = scroll.scrollLeft;
  const ms = (dx / measureScale) * 1000;
  zoomAnchoring = true;
  emit('update:pxPerSec', nextPps);
  void nextTick(() => {
    scroll.scrollLeft = oldScrollLeft - dx + (ms / 1000) * nextPps;
    zoomAnchoring = false;
  });
}

function onWheel(e: WheelEvent): void {
  if (!(e.ctrlKey || e.metaKey)) return; // plain wheel scrolls, as today
  e.preventDefault(); // stop the browser page-zoom / pinch-zoom
  // Ctrl/Cmd+wheel AND trackpad pinch both arrive here (browsers report
  // pinch as wheel with ctrlKey — MDN), measured against the old zoom.
  zoomAnchored(zoomFromWheel(props.pxPerSec, e.deltaY, e.deltaMode), e.clientX, props.pxPerSec);
}

onMounted(() => rootEl.value?.addEventListener('wheel', onWheel, { passive: false }));
onBeforeUnmount(() => rootEl.value?.removeEventListener('wheel', onWheel));

watch(
  () => props.pxPerSec,
  (next, prev) => {
    const scroll = rootEl.value;
    if (!scroll || next === prev || prev === undefined) return;
    if (zoomAnchoring) return; // the wheel path anchored itself pre-emit
    // Stepper-driven: re-anchor at the horizontal center of the viewport.
    // Fires pre-render, so the measurements below are the OLD layout.
    zoomAnchored(next, scroll.getBoundingClientRect().left + scroll.clientWidth / 2, prev);
  },
);
</script>

<template>
  <div ref="rootEl" class="timeline-scroll">
    <div class="timeline-inner" :style="{ width: `${150 + contentWidth}px` }">
      <div ref="headersEl" class="track-headers">
        <div class="headers-spacer" />
        <!-- Plan 073: the Titles affordance. Position 0 of BOTH columns (here
             and before the track-body v-for) keeps the two lists aligned. -->
        <div v-if="showCardGhosts && !hasCardsTrack" class="track-header ghost-row">
          <div class="header-text">
            <div class="name">Titles</div>
            <div class="sub">no cards yet — click below to add one</div>
          </div>
        </div>
        <!-- Mirrored stub: .lane-stub and .measure-lane must be the same box,
             or every row below them shifts by the difference. -->
        <div
          v-if="lanes.length"
          class="lane-stub"
          :class="{ 'is-diverged': syncStatus === 'diverged' }"
        >
          <div class="name">RECORDED</div>
          <div class="sub">{{ laneSub }}</div>
        </div>
        <div
          v-for="(track, trackIndex) in built.tracks"
          :key="track.id"
          class="track-header"
          :class="{ 'is-scene': trackIndex > 0 || track.id.startsWith('scene:') }"
          :data-scene-index="track.id.startsWith('scene:') ? track.id.slice(6) : undefined"
        >
          <span
            v-if="track.id.startsWith('scene:')"
            class="scene-grip"
            title="Drag to reorder scenes"
            >⠿</span
          >
          <div
            class="header-text"
            @click="track.id.startsWith('scene:') && selectScene(Number(track.id.slice(6)))"
          >
            <div class="name">{{ track.name }}</div>
            <!-- One axis (plan 067): a scene row's header names its window on
                 the program axis, so the space to its left reads as position
                 rather than as a gap. -->
            <div v-if="track.id.startsWith('scene:')" class="sub">
              {{ rowWindow(track) }} · {{ track.sub.split(' · ')[1] }}
            </div>
            <div v-else class="sub">{{ track.sub }}</div>
          </div>
          <span v-if="track.id.startsWith('scene:') && store" class="header-actions">
            <!-- Plan 086: the popover became a modal (ActionDialog below) —
                 no more right-anchored clipping. The button only opens it. -->
            <button
              class="btn-mini"
              title="Add action to this scene"
              @click.stop="openDialog(Number(track.id.slice(6)), $event)"
            >
              + act
            </button>
            <button
              class="btn-mini danger"
              title="Delete this scene"
              @click.stop="deleteScene(Number(track.id.slice(6)))"
            >
              ×
            </button>
          </span>
        </div>
        <button v-if="store" class="btn-add-scene" @click="addScene">+ add scene</button>
      </div>

      <div
        ref="bodyEl"
        class="timeline-main"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointerleave="onPointerUp"
        @dragover="onPaletteDragOver"
        @dragleave="onPaletteDragLeave"
        @drop="onPaletteDrop"
        tabindex="0"
        @keydown="onBoardKeydown"
      >
        <div class="ruler" :style="{ width: `${contentWidth}px` }">
          <div
            v-for="tick in ticks"
            :key="tick.s"
            class="ruler-tick"
            :style="{ left: `${tick.left}px` }"
          >
            {{ tick.s }}s
          </div>
        </div>

        <MeasurementLane
          v-if="lanes.length"
          :regions="lanes"
          :action-marks="actionMarks"
          :width-px="contentWidth"
          :playhead-ms="playheadMs"
          :status="syncStatus ?? 'estimated'"
          :px-per-sec="pxPerSec"
          @seek="emit('seek', $event)"
        />

        <div v-if="showCardGhosts && !hasCardsTrack" class="track-body ghost-track">
          <button
            class="card-ghost"
            type="button"
            :style="{ left: `${titleCardPx}px` }"
            title="Add a title card (2s)"
            @click="addCard('titleCard')"
          >
            + title card
          </button>
          <button
            class="card-ghost"
            type="button"
            :style="{ left: `${scenesEndPx}px` }"
            :title="`Add an end card (2s)`"
            @click="addCard('endCard')"
          >
            + end card
          </button>
        </div>
        <div
          v-for="(track, trackIndex) in built.tracks"
          :key="track.id"
          class="track-body"
          :class="{
            'is-scene-track': track.id.startsWith('scene:'),
            'is-drop-target':
              track.id.startsWith('scene:') && dropPreview?.sceneIndex === trackSceneIndex(track),
          }"
          :data-scene-index="trackSceneIndex(track)"
          :style="{ width: `${contentWidth}px` }"
        >
          <!-- Plan 069: the slot the dragged clip will drop into. Same
               computation as the drop, so the line cannot lie. -->
          <div
            v-if="
              track.id.startsWith('scene:') && dropPreview?.sceneIndex === trackSceneIndex(track)
            "
            class="drop-rule"
            aria-hidden="true"
            :style="{ left: `${dropPreview?.x ?? 0}px` }"
          />
          <!-- Plan 084: the slot a palette drag will insert into. Same rule
               class as the clip-drag preview — one visual language. -->
          <div
            v-if="
              track.id.startsWith('scene:') && paletteDrop?.sceneIndex === trackSceneIndex(track)
            "
            class="drop-rule"
            aria-hidden="true"
            :style="{ left: `${paletteDrop?.x ?? 0}px` }"
          />
          <!-- Plan 067: a scene row's own extent on the program axis, so the
               space to its left reads as position rather than as a gap. -->
          <span
            v-if="track.id.startsWith('scene:')"
            class="track-window"
            aria-hidden="true"
            :style="{
              left: `${(track.startMs / 1000) * pxPerSec}px`,
              width: `${((rowEndMs(track) - track.startMs) / 1000) * pxPerSec}px`,
            }"
          />
          <div
            v-for="clip in track.clips"
            :key="clip.id"
            class="clip"
            :class="{
              hatched: clip.hatched,
              dead: clip.kind === 'dead',
              card: clip.kind === 'card',
              selected: clip.id === selectedId,
              clickable: true,
              'is-action': clip.kind === 'action',
              'is-breakpoint':
                clip.kind === 'action' && !!clip.action && clip.action.type === 'breakpoint',
              'has-error': isErrorClip(clip),
            }"
            :data-action-index="clip.actionIndex"
            :data-clip-id="clip.id"
            :style="clipStyle(clip)"
            @click.stop="onClipClick(clip)"
            @contextmenu.prevent.stop="onContextMenu($event, clip)"
          >
            <div class="glyph"><component :is="clipIcon(clip)" :size="13" :stroke-width="2" /></div>
            <div class="label">{{ clip.label }}</div>
            <div class="dur">{{ timecode(clip.durationMs) }}</div>
            <span
              v-if="hasRetime(clip)"
              class="retime-handle"
              title="Drag to retime (1s snap)"
              @pointerdown.stop="onRetimeDown($event, clip)"
              @pointermove="onRetimeMove"
              @pointerup="onRetimeUp"
              @pointercancel="onRetimeCancel"
              @lostpointercapture="onRetimeCancel"
            />
            <!-- Plan 073: the one honest way to remove a card — `titleCard.text`
                 is a required inspector field, so emptying it cannot delete. -->
            <button
              v-if="store && clip.kind === 'card'"
              class="card-remove"
              type="button"
              :title="`Remove ${clip.id === 'card:title' ? 'title' : 'end'} card`"
              @click.stop="store.removeCard(clip.id === 'card:title' ? 'titleCard' : 'endCard')"
            >
              ×
            </button>
          </div>

          <!-- Plan 073: ghost chips for a MISSING card inside an existing
               Titles row (the other card exists). Keyed off the model; a card
               with duration 0 counts as absent for the board's clips. -->
          <template v-if="track.id === 'cards' && showCardGhosts">
            <button
              v-if="!props.model.titleCard"
              class="card-ghost"
              type="button"
              :style="{ left: '0px' }"
              title="Add a title card (2s)"
              @click="addCard('titleCard')"
            >
              + title card
            </button>
            <button
              v-if="!props.model.endCard"
              class="card-ghost"
              type="button"
              :style="{ left: `${scenesEndPx}px` }"
              title="Add an end card (2s)"
              @click="addCard('endCard')"
            >
              + end card
            </button>
          </template>
          <!-- One axis (plan 067): the same amber line in every row, so the
               program reads as one thing. The timecode flag rides the first
               row only. -->
          <div class="playhead" :style="{ left: `${(playheadMs / 1000) * pxPerSec}px` }">
            <span v-if="trackIndex === 0" class="flag">{{ timecode(playheadMs) }}</span>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="retimeDrag && retimeReadout"
      class="retime-readout mono"
      :style="{ left: `${retimeReadout.x + 12}px`, top: `${retimeReadout.y - 28}px` }"
    >
      {{ retimeLabel(retimeDrag) }}
    </div>

    <!-- Plan 086: the shared searchable action dialog (one mount per board;
         the popover it replaces clipped off-viewport on wide headers). -->
    <ActionDialog
      :open="dialogOpen ? `Add action — scene ${dialogScene + 1}` : null"
      @choose="onDialogChoose"
      @close="onDialogClose"
    />

    <!-- Plan 093: the clip context menu. Fixed overlay closes on any
         click/Escape; items route through the store's clipboard methods. -->
    <div
      v-if="menu"
      class="ctx-backdrop"
      @click="closeMenu"
      @contextmenu.prevent="closeMenu"
      @keydown.escape="closeMenu"
    >
      <div class="ctx-menu" role="menu" :style="{ left: `${menu.x}px`, top: `${menu.y}px` }">
        <button role="menuitem" class="ctx-item" @click="menuRun('cut')">Cut</button>
        <button role="menuitem" class="ctx-item" @click="menuRun('copy')">Copy</button>
        <div class="ctx-sep"></div>
        <button
          role="menuitem"
          class="ctx-item"
          :disabled="!store?.hasClipboard()"
          @click="menuRun('before')"
        >
          Paste before
        </button>
        <button
          role="menuitem"
          class="ctx-item"
          :disabled="!store?.hasClipboard()"
          @click="menuRun('after')"
        >
          Paste after
        </button>
        <button
          role="menuitem"
          class="ctx-item"
          :disabled="!store?.hasClipboard()"
          @click="menuRun('replace')"
        >
          Replace
        </button>
        <div class="ctx-sep"></div>
        <button role="menuitem" class="ctx-item danger" @click="menuRun('delete')">Delete</button>
      </div>
    </div>
  </div>
</template>
