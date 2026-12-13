<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { EditOp, NodeRef, SourceEntry, WrapLayout } from '@codeframe/core';
import { t } from '../../i18n';
import { structureShortcut } from '../../platform';
import { structuralId } from '../../structure';
import PropertySection from './PropertySection.vue';

const props = defineProps<{
  node: NodeRef;
  entries: Record<string, SourceEntry>;
  /** There is a sibling in the same file to move before / after. */
  canMoveUp: boolean;
  canMoveDown: boolean;
}>();
const emit = defineEmits<{ edit: [op: EditOp]; move: [dir: 'up' | 'down'] }>();

const id = computed(() => structuralId(props.node));
/** Unwrapping keeps the children of an element; a component use has none in this template. */
const canUnwrap = computed(() => !!id.value && props.entries[id.value]?.kind === 'element');

const wrapOpen = ref(false);
const wrapButton = ref<HTMLButtonElement | null>(null);
// The menu belongs to one selection.
watch(
  () => props.node.key,
  () => (wrapOpen.value = false),
);

/** Escape closes the open menu and gives the focus back to the trigger; closed, it is left to the app. */
function closeWrap(e: KeyboardEvent) {
  if (!wrapOpen.value) return;
  e.stopPropagation();
  wrapOpen.value = false;
  void nextTick(() => wrapButton.value?.focus());
}
const WRAPS: { layout: WrapLayout; key: 'structure.wrapRow' | 'structure.wrapColumn' | 'structure.wrapGrid' }[] = [
  { layout: 'flex-row', key: 'structure.wrapRow' },
  { layout: 'flex-column', key: 'structure.wrapColumn' },
  { layout: 'grid', key: 'structure.wrapGrid' },
];

const title = (label: string, keys?: string) => (keys ? `${label} (${keys})` : label);

function send(kind: 'duplicate' | 'delete' | 'unwrap') {
  if (id.value) emit('edit', { kind, id: id.value });
}

function wrap(layout: WrapLayout) {
  wrapOpen.value = false;
  if (id.value) emit('edit', { kind: 'wrap', id: id.value, layout });
}
</script>

<template>
  <PropertySection id="structure" :title="t('section.structure')">
    <div class="cf-structure" role="group" :aria-label="t('structure.label')">
      <button
        type="button"
        class="cf-btn"
        data-test="structure-move-up"
        :disabled="!canMoveUp"
        :aria-label="t('structure.moveUp')"
        :title="title(t('structure.moveUp'), structureShortcut('moveUp'))"
        @click="emit('move', 'up')"
      >
        {{ t('structure.moveUp') }}
      </button>
      <button
        type="button"
        class="cf-btn"
        data-test="structure-move-down"
        :disabled="!canMoveDown"
        :aria-label="t('structure.moveDown')"
        :title="title(t('structure.moveDown'), structureShortcut('moveDown'))"
        @click="emit('move', 'down')"
      >
        {{ t('structure.moveDown') }}
      </button>
      <button
        type="button"
        class="cf-btn"
        data-test="structure-duplicate"
        :disabled="!id"
        :aria-label="t('structure.duplicate')"
        :title="title(t('structure.duplicate'), structureShortcut('duplicate'))"
        @click="send('duplicate')"
      >
        {{ t('structure.duplicate') }}
      </button>
      <button
        type="button"
        class="cf-btn"
        ref="wrapButton"
        data-test="structure-wrap"
        aria-controls="cf-structure-wrap-menu"
        :aria-expanded="wrapOpen"
        :disabled="!id"
        :aria-label="t('structure.wrap')"
        :title="t('structure.wrap')"
        @click="wrapOpen = !wrapOpen"
        @keydown.esc="closeWrap"
      >
        {{ t('structure.wrap') }}
      </button>
      <div v-if="wrapOpen" id="cf-structure-wrap-menu" class="cf-structure__menu">
        <button
          v-for="w in WRAPS"
          :key="w.layout"
          type="button"
          class="cf-btn"
          :data-test="`structure-wrap-${w.layout}`"
          @click="wrap(w.layout)"
          @keydown.esc="closeWrap"
        >
          {{ t(w.key) }}
        </button>
      </div>
      <button
        type="button"
        class="cf-btn"
        data-test="structure-unwrap"
        :disabled="!canUnwrap"
        :aria-label="t('structure.unwrap')"
        :title="t('structure.unwrap')"
        @click="send('unwrap')"
      >
        {{ t('structure.unwrap') }}
      </button>
      <button
        type="button"
        class="cf-btn"
        data-test="structure-delete"
        :disabled="!id"
        :aria-label="t('structure.delete')"
        :title="title(t('structure.delete'), structureShortcut('delete'))"
        @click="send('delete')"
      >
        {{ t('structure.delete') }}
      </button>
    </div>
  </PropertySection>
</template>

<style scoped>
.cf-structure {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 12px 8px;
}

.cf-structure__menu {
  display: flex;
  flex-basis: 100%;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--cf-border);
  border-radius: var(--cf-radius);
}

.cf-structure__menu .cf-btn {
  text-align: left;
}

.cf-structure .cf-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
