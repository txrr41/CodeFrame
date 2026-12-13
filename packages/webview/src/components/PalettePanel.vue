<script setup lang="ts">
import { computed } from 'vue';
import type { InsertNode } from '@codeframe/core';
import { t } from '../i18n';
import { HTML_ITEMS, VUETIFY_ITEMS } from '../palette';

const props = defineProps<{
  components: { name: string; file: string }[];
  library: 'vuetify' | null;
  /** There is somewhere to insert (a selection). Dragging does not need it. */
  canInsert: boolean;
}>();
const emit = defineEmits<{
  insert: [node: InsertNode];
  dragStart: [node: InsertNode, label: string, x: number, y: number];
  dragMove: [x: number, y: number];
  dragEnd: [x: number, y: number];
  /** The item lost the pointer capture mid-drag (the drag itself follows the window). */
  dragLost: [];
}>();

/** The pointer moves this far before a press becomes a drag; less is a click. */
const THRESHOLD = 4;

type Item = { id: string; label: string; node: () => InsertNode };

const groups = computed<{ id: string; title: string; items: Item[] }[]>(() => {
  const out = [
    {
      id: 'html',
      title: t('palette.html'),
      items: HTML_ITEMS.map((i) => ({
        id: i.tag,
        label: t(i.labelKey),
        node: (): InsertNode => ({ type: 'element', tag: i.tag, text: i.textKey ? t(i.textKey) : null }),
      })),
    },
    {
      id: 'project',
      title: t('palette.project'),
      items: props.components.map((c) => ({
        id: c.file,
        // Two components with the same name in different folders show their folder.
        label: props.components.filter((o) => o.name === c.name).length > 1 ? `${c.name} (${c.file.split('/').slice(0, -1).join('/')})` : c.name,
        node: (): InsertNode => ({ type: 'component', name: c.name, file: c.file }),
      })),
    },
  ];
  if (props.library === 'vuetify') {
    out.push({
      id: 'vuetify',
      title: t('palette.vuetify'),
      items: VUETIFY_ITEMS.map((name) => ({ id: name, label: name, node: (): InsertNode => ({ type: 'component', name, file: null }) })),
    });
  }
  return out;
});

let press: { x: number; y: number; id: number; item: Item; dragging: boolean } | null = null;
/** A drag ends with a click on the item: it must not insert. */
let swallowClick = false;
let swallowTimer: ReturnType<typeof setTimeout> | undefined;
const SWALLOW_MS = 300;

function stopSwallow() {
  swallowClick = false;
  clearTimeout(swallowTimer);
}

function onDown(e: PointerEvent, item: Item) {
  if (e.button !== 0) return;
  press = { x: e.clientX, y: e.clientY, id: e.pointerId, item, dragging: false };
  // Without the capture the moves over the app iframe would go to the app, not here.
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}

function onMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return;
  if (!press.dragging) {
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
    press.dragging = true;
    swallowClick = true;
    clearTimeout(swallowTimer);
    emit('dragStart', press.item.node(), press.item.label, e.clientX, e.clientY);
  }
  emit('dragMove', e.clientX, e.clientY);
}

function onUp(e: PointerEvent) {
  const p = press;
  press = null;
  (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  if (p?.dragging) {
    // The click that follows the release (if any) comes right away; later ones are real.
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

function onClick(item: Item) {
  if (swallowClick) {
    stopSwallow();
    return;
  }
  if (props.canInsert) emit('insert', item.node());
}
</script>

<template>
  <section class="cf-panel cf-palette" :aria-label="t('tab.components')">
    <p v-if="!canInsert" class="cf-palette__hint">{{ t('palette.hint') }}</p>
    <div v-for="g in groups" :key="g.id" class="cf-palette__group" role="group" :aria-label="g.title">
      <h3 class="cf-palette__title">{{ g.title }}</h3>
      <p v-if="!g.items.length" class="cf-panel__empty">{{ t('palette.empty') }}</p>
      <div class="cf-palette__items">
        <button
          v-for="item in g.items"
          :key="item.id"
          type="button"
          class="cf-palette__item"
          data-test="palette-item"
          :data-item="item.id"
          :aria-disabled="!canInsert"
          @pointerdown="onDown($event, item)"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onCancel"
          @lostpointercapture="onLost"
          @click="onClick(item)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cf-palette {
  overflow: auto;
  padding-bottom: 8px;
}

.cf-palette__hint {
  margin: 0;
  padding: 8px 12px;
  color: var(--cf-muted);
}

.cf-palette__title {
  margin: 0;
  padding: 8px 12px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--cf-muted);
}

.cf-palette__items {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0 12px;
}

.cf-palette__item {
  height: var(--cf-control-h);
  padding: 0 10px;
  border: 1px solid var(--cf-contrast-border);
  border-radius: var(--cf-radius);
  background: var(--cf-control-bg);
  color: var(--cf-control-fg);
  font: inherit;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.cf-palette__item:hover {
  background: var(--cf-control-hover);
}

.cf-palette__item[aria-disabled='true'] {
  opacity: 0.7;
}
</style>
