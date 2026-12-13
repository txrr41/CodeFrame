<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { t } from '../i18n';

const TABS = ['layers', 'components'] as const;
type Tab = (typeof TABS)[number];

const tab = ref<Tab>('layers');
const tabs = ref<HTMLElement | null>(null);
defineProps<{ /** The tab a drag rests on, about to open. */ spring?: string | null }>();

defineExpose({
  /** The tab button under a point, or null. */
  tabAt(x: number, y: number): string | null {
    const el = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-tab]') ?? null;
    return el && tabs.value?.contains(el) ? el.dataset.tab ?? null : null;
  },
  activate(id: string) {
    if ((TABS as readonly string[]).includes(id)) tab.value = id as Tab;
  },
});

async function onKey(e: KeyboardEvent, current: Tab) {
  const i = TABS.indexOf(current);
  let next: Tab | null = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = TABS[(i + 1) % TABS.length]!;
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = TABS[(i + TABS.length - 1) % TABS.length]!;
  else if (e.key === 'Home') next = TABS[0]!;
  else if (e.key === 'End') next = TABS[TABS.length - 1]!;
  if (!next) return;
  e.preventDefault();
  tab.value = next;
  await nextTick();
  tabs.value?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
}
</script>

<template>
  <div class="cf-left">
    <div ref="tabs" class="cf-left__tabs" role="tablist" :aria-label="t('tab.label')">
      <button
        v-for="id in TABS"
        :id="`cf-tab-${id}`"
        :key="id"
        type="button"
        role="tab"
        class="cf-left__tab"
        :data-tab="id"
        :data-spring="spring === id ? '' : undefined"
        :aria-selected="tab === id"
        :aria-controls="`cf-tabpanel-${id}`"
        :tabindex="tab === id ? 0 : -1"
        @click="tab = id"
        @keydown="onKey($event, id)"
      >
        {{ t(id === 'layers' ? 'tab.layers' : 'tab.components') }}
      </button>
    </div>
    <div v-for="id in TABS" v-show="tab === id" :id="`cf-tabpanel-${id}`" :key="id" class="cf-left__panel" role="tabpanel" :aria-labelledby="`cf-tab-${id}`">
      <slot :name="id" />
    </div>
  </div>
</template>

<style scoped>
.cf-left__tab[data-spring] {
  outline: 2px solid var(--cf-accent);
  outline-offset: -2px;
}

.cf-left {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--cf-panel);
  border-right: 1px solid var(--cf-border);
}

.cf-left__tabs {
  display: flex;
  border-bottom: 1px solid var(--cf-border);
}

.cf-left__tab {
  flex: 1;
  height: 32px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--cf-muted);
  font: inherit;
  cursor: pointer;
}

.cf-left__tab:hover {
  background: var(--cf-hover);
}

.cf-left__tab[aria-selected='true'] {
  border-bottom-color: var(--cf-accent);
  color: var(--cf-fg);
}

.cf-left__panel {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.cf-left__panel > :deep(*) {
  flex: 1;
  min-height: 0;
}
</style>
