<script lang="ts">
import type { SourceEntry, TreeNode } from '@codeframe/core';

export type LayerRow = { key: string; depth: number; label: string; kind: SourceEntry['kind'] };

/** Depth-first rows of the tree. A component instance is named after the component; otherwise after its element. */
export function flattenTree(tree: TreeNode[], entries: Record<string, SourceEntry>): LayerRow[] {
  const rows: LayerRow[] = [];
  const stack: { node: TreeNode; depth: number }[] = tree.map((node) => ({ node, depth: 1 })).reverse();
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    const use = node.useIds[0] !== undefined ? entries[node.useIds[0]] : undefined;
    const own = node.ownId !== undefined ? entries[node.ownId] : undefined;
    const shown = use ?? own;
    rows.push({ key: node.key, depth, label: shown?.tag ?? node.ownId ?? node.useIds[0] ?? node.key, kind: shown?.kind ?? (use || node.ownId === undefined ? 'component' : 'element') });
    for (let i = node.children.length - 1; i >= 0; i--) stack.push({ node: node.children[i], depth: depth + 1 });
  }
  return rows;
}
</script>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { Placement } from '@codeframe/core';
import { t } from '../i18n';
import { containerId, rowDropPosition } from '../structure';

const props = withDefaults(
  defineProps<{
    tree: TreeNode[];
    entries: Record<string, SourceEntry>;
    selectedKey: string | null;
    /** False in navigate mode: the selection is kept (arrows move from it) but not shown. */
    showSelection?: boolean;
    /** Rows can be dragged (edit mode). */
    draggable?: boolean;
    /** The row a drag is over and where in it the drop would go. */
    drop?: { key: string; position: Placement; valid: boolean } | null;
  }>(),
  { showSelection: true, draggable: false, drop: null },
);
const emit = defineEmits<{
  select: [key: string];
  dragStart: [key: string, label: string, x: number, y: number];
  dragMove: [x: number, y: number];
  dragEnd: [x: number, y: number];
  /** The item lost the pointer capture mid-drag (the drag itself follows the window). */
  dragLost: [];
}>();

/** The row under a point, or null. */
function rowAt(x: number, y: number): HTMLElement | null {
  const hit = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-key]') ?? null;
  return hit && list.value?.contains(hit) ? hit : null;
}
function nodeOf(key: string, nodes: TreeNode[] = props.tree): TreeNode | null {
  for (const n of nodes) {
    if (n.key === key) return n;
    const hit = nodeOf(key, n.children);
    if (hit) return hit;
  }
  return null;
}

/** The drag target the layers tree is: it answers where a point would drop at once. */
defineExpose({
  containsPoint(x: number, y: number): boolean {
    const hit = document.elementFromPoint?.(x, y) ?? null;
    return !!hit && !!list.value?.contains(hit);
  },
  probe() {},
  slotAt(x: number, y: number): { refKey: string; position: Placement } | null {
    const el = rowAt(x, y);
    const node = el?.dataset.key ? nodeOf(el.dataset.key) : null;
    if (!el || !node) return null;
    const box = el.getBoundingClientRect();
    // The root of a component acts on its use (as with a click): nothing goes inside it.
    const canContain = !node.useIds.length && !!containerId(node, props.entries);
    return { refKey: node.key, position: rowDropPosition(y - box.top, box.height, canContain) };
  },
});

// Pressing a row and moving past the threshold drags it; less is a click.
const THRESHOLD = 4;
const SWALLOW_MS = 300;
let press: { x: number; y: number; id: number; key: string; label: string; dragging: boolean } | null = null;
let swallowClick = false;
let swallowTimer: ReturnType<typeof setTimeout> | undefined;
function stopSwallow() {
  swallowClick = false;
  clearTimeout(swallowTimer);
}
function onDown(e: PointerEvent, row: LayerRow) {
  if (e.button !== 0 || !props.draggable) return;
  press = { x: e.clientX, y: e.clientY, id: e.pointerId, key: row.key, label: row.label, dragging: false };
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}
function onMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return;
  if (!press.dragging) {
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
    press.dragging = true;
    swallowClick = true;
    clearTimeout(swallowTimer);
    emit('dragStart', press.key, press.label, e.clientX, e.clientY);
  }
  emit('dragMove', e.clientX, e.clientY);
}
function onUp(e: PointerEvent) {
  const p = press;
  press = null;
  (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  if (p?.dragging) {
    swallowTimer = setTimeout(stopSwallow, SWALLOW_MS);
    emit('dragEnd', e.clientX, e.clientY);
  }
}
/** The capture is gone (e.g. the item was hidden): forget the press; the window listeners end the drag. */
function onLost() {
  const p = press;
  press = null;
  if (p?.dragging) {
    swallowTimer = setTimeout(stopSwallow, SWALLOW_MS);
    emit('dragLost');
  }
}
function onCancel() {
  if (press?.dragging) emit('dragEnd', -1, -1);
  press = null;
  stopSwallow();
}
function onClick(key: string) {
  if (swallowClick) {
    stopSwallow();
    return;
  }
  emit('select', key);
}

const rows = computed(() => flattenTree(props.tree, props.entries));
const list = ref<HTMLElement | null>(null);

/** Roving tabindex: the selected row, or the first one. */
const focusKey = computed(() => (rows.value.some((r) => r.key === props.selectedKey) ? props.selectedKey : rows.value[0]?.key ?? null));

function onKey(e: KeyboardEvent) {
  // Alt+arrows move the element in the code (App); they do not move the selection.
  if (e.altKey) return;
  const all = rows.value;
  if (!all.length) return;
  const i = all.findIndex((r) => r.key === props.selectedKey);
  let next: number | null = null;
  if (e.key === 'ArrowDown') next = i < 0 ? 0 : Math.min(all.length - 1, i + 1);
  else if (e.key === 'ArrowUp') next = i < 0 ? 0 : Math.max(0, i - 1);
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = all.length - 1;
  else if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLElement && e.target.dataset.key) {
    e.preventDefault();
    emit('select', e.target.dataset.key);
    return;
  }
  if (next === null) return;
  e.preventDefault();
  if (all[next].key !== props.selectedKey) emit('select', all[next].key);
}

// Keyboard focus follows the selection while the focus is inside the tree.
watch(
  () => props.selectedKey,
  async (key) => {
    if (!key || !list.value?.contains(document.activeElement)) return;
    await nextTick();
    [...(list.value?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((el) => el.dataset.key === key)?.focus();
  },
);
</script>

<template>
  <section class="cf-panel cf-layers" aria-labelledby="cf-layers-title">
    <h2 id="cf-layers-title" class="cf-panel__title">{{ t('layers.title') }}</h2>
    <ul v-if="rows.length" ref="list" class="cf-layers__tree" role="tree" :aria-label="t('layers.tree')" @keydown="onKey">
      <li
        v-for="row in rows"
        :key="row.key"
        class="cf-layers__item"
        role="treeitem"
        :data-key="row.key"
        :aria-level="row.depth"
        :aria-selected="showSelection && row.key === selectedKey"
        :tabindex="row.key === focusKey ? 0 : -1"
        :style="{ '--cf-depth': row.depth - 1 }"
        :data-drop="drop?.key === row.key ? drop.position : undefined"
        :data-drop-invalid="drop?.key === row.key && !drop.valid ? '' : undefined"
        @pointerdown="onDown($event, row)"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onCancel"
        @lostpointercapture="onLost"
        @click="onClick(row.key)"
      >
        <svg class="cf-icon cf-layers__icon" viewBox="0 0 24 24" aria-hidden="true">
          <template v-if="row.kind === 'component'">
            <path d="M12 3 21 12 12 21 3 12z" />
          </template>
          <template v-else>
            <rect x="4" y="4" width="16" height="16" rx="2" />
          </template>
        </svg>
        <span class="cf-layers__label">{{ row.label }}</span>
        <span v-if="drop?.key === row.key && !drop.valid" class="cf-layers__invalid">{{ t('drop.invalid') }}</span>
      </li>
    </ul>
    <p v-else class="cf-panel__empty">{{ t('layers.empty') }}</p>
  </section>
</template>

<style scoped>
.cf-layers {
  border-right: 1px solid var(--cf-border);
}

.cf-layers__tree {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0 0 8px;
  overflow: auto;
  list-style: none;
}

.cf-layers__item {
  display: flex;
  align-items: center;
  gap: 6px;
  height: var(--cf-control-h);
  padding: 0 8px 0 calc(12px + var(--cf-depth) * 12px);
  position: relative;
  cursor: pointer;
  white-space: nowrap;
  touch-action: none;
  user-select: none;
}

.cf-layers__item[data-drop='before'] {
  box-shadow: inset 0 2px 0 var(--cf-accent);
}

.cf-layers__item[data-drop='after'] {
  box-shadow: inset 0 -2px 0 var(--cf-accent);
}

.cf-layers__item[data-drop='inside'] {
  outline: 2px solid var(--cf-accent);
  outline-offset: -2px;
}

.cf-layers__item[data-drop-invalid] {
  box-shadow: none;
  outline: 2px dashed var(--cf-error);
  outline-offset: -2px;
}

.cf-layers__invalid {
  margin-left: auto;
  padding: 0 6px;
  border: 1px solid var(--cf-error);
  border-radius: 2px;
  background: var(--cf-widget);
  color: var(--cf-error);
  font-size: 11px;
  line-height: 16px;
}

.cf-layers__item:hover {
  background: var(--cf-hover);
}

.cf-layers__item[aria-selected='true'] {
  background: var(--cf-selected-bg);
  color: var(--cf-selected-fg);
}

.cf-layers__item:focus-visible {
  outline-offset: -2px;
}

.cf-layers__icon {
  width: 14px;
  height: 14px;
  color: var(--cf-muted);
}

.cf-layers__item[aria-selected='true'] .cf-layers__icon {
  color: inherit;
}

.cf-layers__label {
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
