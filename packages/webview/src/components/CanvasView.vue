<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { DropSlot, HostToRuntime, InspectData, Mode, NodeRef, Rect, RuntimeToHost, TreeNode } from '@codeframe/core';
import { t } from '../i18n';
import SelectionOverlay from './SelectionOverlay.vue';

/** Logical width the app is rendered at before scaling to fit (desktop). */
const FRAME_WIDTH = 1440;

const props = defineProps<{
  appUrl: string;
  token: string;
  mode: Mode;
  selectedKey: string | null;
  label: string;
  /** Where a drag would drop: drawn over the app. */
  dropIndicator?: { line: Rect; valid: boolean; inside?: boolean } | null;
}>();
type CanvasKey = 'Escape' | 'e' | 'undo' | 'redo' | 'delete' | 'duplicate' | 'moveUp' | 'moveDown';
const CANVAS_KEYS = new Set<unknown>(['Escape', 'e', 'undo', 'redo', 'delete', 'duplicate', 'moveUp', 'moveDown']);
const emit = defineEmits<{
  tree: [tree: TreeNode[]];
  select: [node: NodeRef | null];
  hover: [node: NodeRef | null];
  key: [key: CanvasKey];
  /** A runtime finished its handshake (first load or a reload): the parent re-applies its state. */
  ready: [];
  inspected: [key: string, data: InspectData];
  textCommit: [key: string, text: string];
  /** The runtime is dragging the node `key` over `slot` (null: over nothing). */
  dragOver: [key: string, slot: DropSlot | null];
  dragCancel: [key: string];
  drop: [key: string, slot: DropSlot];
  /** The answer to the latest `probe`. */
  dropSlot: [slot: DropSlot | null];
  /** The page reloaded: whatever was being dragged is gone. */
  reset: [];
}>();

const container = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);
const box = ref({ width: 0, height: 0 });
const ready = ref(false);
const hoverKey = ref<string | null>(null);
const rects = ref<Record<string, Rect | null>>({});

const origin = computed(() => {
  try {
    return new URL(props.appUrl).origin;
  } catch {
    return null;
  }
});

/** Scale to fit the width; never zoom in. Without a measured box (hidden or tests) stay at 1. */
const scale = computed(() => (box.value.width > 0 ? Math.min(1, box.value.width / FRAME_WIDTH) : 1));
const frameStyle = computed(() => ({
  width: `${FRAME_WIDTH}px`,
  height: box.value.height > 0 ? `${box.value.height / scale.value}px` : '100%',
  transform: `scale(${scale.value})`,
}));

const showOverlay = computed(() => props.mode === 'edit');
const selectedRect = computed(() => (props.selectedKey ? (rects.value[props.selectedKey] ?? null) : null));
const hoverRect = computed(() => (hoverKey.value && hoverKey.value !== props.selectedKey ? (rects.value[hoverKey.value] ?? null) : null));

function send(msg: HostToRuntime) {
  const win = frame.value?.contentWindow;
  if (win && origin.value) win.postMessage(msg, origin.value);
}

/** Messages from the parent (inspect, force state) go out only after the handshake; before it the runtime would drop them. */
let probeSeq = 0;

defineExpose({
  post(msg: HostToRuntime): void {
    if (ready.value) send(msg);
  },
  /** Asks where a drop at the pointer (viewport pixels of the webview) would land; answered by `dropSlot`. */
  probe(clientX: number, clientY: number, dragKey: string | null): void {
    const r = frame.value?.getBoundingClientRect();
    if (!ready.value || !r) return;
    send({ type: 'cf:dropProbe', probe: ++probeSeq, x: (clientX - r.left) / scale.value, y: (clientY - r.top) / scale.value, dragKey });
  },
  /** The point (viewport pixels of the webview) is over the app. */
  containsPoint(clientX: number, clientY: number): boolean {
    const r = frame.value?.getBoundingClientRect();
    return !!r && clientX >= r.left && clientX < r.right && clientY >= r.top && clientY < r.bottom;
  },
});

const POSITIONS = new Set<unknown>(['before', 'after', 'inside']);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** The runtime is the user's app: what it sends is checked. */
function asDropSlot(d: unknown): DropSlot | null {
  const v = d as Partial<DropSlot> | null;
  if (typeof v !== 'object' || v === null || typeof v.refKey !== 'string' || !POSITIONS.has(v.position)) return null;
  const l = v.line as Partial<Rect> | null | undefined;
  if (typeof l !== 'object' || l === null || !finite(l.x) || !finite(l.y) || !finite(l.width) || !finite(l.height)) return null;
  return { refKey: v.refKey, position: v.position!, line: { x: l.x, y: l.y, width: l.width, height: l.height } };
}

function isInspectData(d: unknown): d is InspectData {
  const v = d as Partial<InspectData> | null;
  return typeof v === 'object' && v !== null && typeof v.styles === 'object' && v.styles !== null && Array.isArray(v.classes) && Array.isArray(v.components);
}

function onLoad() {
  // Every page load starts a new runtime: handshake again.
  ready.value = false;
  rects.value = {};
  hoverKey.value = null;
  emit('reset');
  send({ type: 'cf:hello', token: props.token });
}

function asRuntimeMessage(data: unknown): RuntimeToHost | null {
  if (typeof data !== 'object' || data === null) return null;
  const type = (data as { type?: unknown }).type;
  return typeof type === 'string' && type.startsWith('cf:') ? (data as RuntimeToHost) : null;
}

function onMessage(e: MessageEvent) {
  // Only the app iframe, from the app origin, is the runtime.
  if (!frame.value || e.source !== frame.value.contentWindow || e.origin !== origin.value) return;
  const msg = asRuntimeMessage(e.data);
  if (!msg) return;

  if (msg.type === 'cf:ready') {
    if (msg.token !== props.token) return;
    ready.value = true;
    send({ type: 'cf:setMode', mode: props.mode });
    if (props.selectedKey) send({ type: 'cf:selectByKey', key: props.selectedKey });
    emit('ready');
    return;
  }
  if (!ready.value) return;

  switch (msg.type) {
    case 'cf:tree':
      if (Array.isArray(msg.tree)) emit('tree', msg.tree);
      break;
    case 'cf:select':
      emit('select', msg.node);
      break;
    case 'cf:hover':
      hoverKey.value = msg.node?.key ?? null;
      emit('hover', msg.node);
      break;
    case 'cf:rect':
      if (typeof msg.key === 'string') rects.value = { ...rects.value, [msg.key]: msg.rect };
      break;
    case 'cf:key':
      // Shortcuts pressed while the focus is inside the app.
      if (CANVAS_KEYS.has(msg.key)) emit('key', msg.key as CanvasKey);
      break;
    case 'cf:dragOver': {
      if (typeof msg.key !== 'string') break;
      // A malformed slot is no slot.
      emit('dragOver', msg.key, msg.slot === null ? null : asDropSlot(msg.slot));
      break;
    }
    case 'cf:dragCancel':
      if (typeof msg.key === 'string') emit('dragCancel', msg.key);
      break;
    case 'cf:drop': {
      const slot = asDropSlot(msg.slot);
      if (typeof msg.key === 'string' && slot) emit('drop', msg.key, slot);
      break;
    }
    case 'cf:dropSlot': {
      // Only the answer to the latest probe counts.
      if (msg.probe !== probeSeq) break;
      emit('dropSlot', msg.slot === null ? null : asDropSlot(msg.slot));
      break;
    }
    case 'cf:inspected':
      if (typeof msg.key === 'string' && isInspectData(msg.data)) emit('inspected', msg.key, msg.data);
      break;
    case 'cf:textCommit':
      if (typeof msg.key === 'string' && typeof msg.text === 'string') emit('textCommit', msg.key, msg.text);
      break;
  }
}

watch(
  () => props.mode,
  (mode) => {
    if (!ready.value) return;
    send({ type: 'cf:setMode', mode });
    if (mode === 'navigate') {
      hoverKey.value = null;
      send({ type: 'cf:clearHover' });
    }
  },
);

// A new token (the dev server restarted) needs a new handshake, even with the same app URL.
watch(
  () => props.token,
  () => {
    ready.value = false;
    rects.value = {};
    hoverKey.value = null;
    send({ type: 'cf:hello', token: props.token });
  },
);

watch(
  () => props.selectedKey,
  (key) => {
    if (ready.value) send({ type: 'cf:selectByKey', key });
  },
);

let observer: ResizeObserver | undefined;
onMounted(() => {
  window.addEventListener('message', onMessage);
  if (typeof ResizeObserver !== 'undefined' && container.value) {
    observer = new ResizeObserver(([entry]) => {
      box.value = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    observer.observe(container.value);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('message', onMessage);
  observer?.disconnect();
});
</script>

<template>
  <div ref="container" class="cf-canvas" :data-mode="mode">
    <div class="cf-canvas__stage">
      <iframe ref="frame" class="cf-canvas__frame" :src="appUrl" :title="t('canvas.frameTitle')" :style="frameStyle" @load="onLoad" />
      <SelectionOverlay
        v-if="showOverlay || dropIndicator"
        :selected="showOverlay ? selectedRect : null"
        :hover="showOverlay ? hoverRect : null"
        :scale="scale"
        :label="label"
        :drop-indicator="dropIndicator ?? null"
      />
    </div>
  </div>
</template>

<style scoped>
.cf-canvas {
  position: relative;
  height: 100%;
  overflow: hidden;
  background: var(--cf-canvas);
}

.cf-canvas__stage {
  position: absolute;
  inset: 0;
}

.cf-canvas__frame {
  display: block;
  border: 0;
  background: var(--cf-frame-bg);
  transform-origin: 0 0;
}

.cf-canvas[data-mode='edit'] {
  box-shadow: inset 0 0 0 1px var(--cf-accent);
}
</style>
