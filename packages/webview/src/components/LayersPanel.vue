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
import { t } from '../i18n';

const props = withDefaults(
  defineProps<{
    tree: TreeNode[];
    entries: Record<string, SourceEntry>;
    selectedKey: string | null;
    /** False in navigate mode: the selection is kept (arrows move from it) but not shown. */
    showSelection?: boolean;
  }>(),
  { showSelection: true },
);
const emit = defineEmits<{ select: [key: string] }>();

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
        @click="emit('select', row.key)"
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
  cursor: pointer;
  white-space: nowrap;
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
