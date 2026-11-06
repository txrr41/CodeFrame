<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { StatusItem, StatusLevel } from '@codeframe/core';
import { t } from '../i18n';

const props = defineProps<{ items: StatusItem[] }>();
const emit = defineEmits<{ action: [action: NonNullable<StatusItem['action']>] }>();

const openId = ref<StatusItem['id'] | null>(null);
const openItem = computed(() => props.items.find((i) => i.id === openId.value) ?? null);
const itemButtons = ref<Record<string, HTMLButtonElement | null>>({});
const detail = ref<HTMLElement | null>(null);

/** Icon shapes differ per level, so the level never depends on color alone. */
const ICONS: Record<StatusLevel, string[]> = {
  ok: ['M8.5 12.5l2.5 2.5 4.5-5.5'],
  warn: ['M12 9v4', 'M12 16.5h.01'],
  error: ['M9 9l6 6', 'M15 9l-6 6'],
  off: ['M8 12h8'],
};

async function toggle(id: StatusItem['id']) {
  openId.value = openId.value === id ? null : id;
  if (openId.value) {
    await nextTick();
    detail.value?.focus();
  }
}

async function close() {
  const id = openId.value;
  openId.value = null;
  if (id) {
    await nextTick();
    itemButtons.value[id]?.focus();
  }
}
</script>

<template>
  <footer class="cf-status" :aria-label="t('status.bar')">
    <ul class="cf-status__list">
      <li v-for="item in items" :key="item.id">
        <button
          :ref="(el) => (itemButtons[item.id] = el as HTMLButtonElement | null)"
          type="button"
          class="cf-status__item"
          :data-level="item.level"
          :aria-expanded="openId === item.id"
          aria-controls="cf-status-detail"
          :title="t(item.detailKey)"
          @click="toggle(item.id)"
        >
          <svg class="cf-icon cf-status__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="item.level === 'warn'" d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
            <circle v-else cx="12" cy="12" r="9" />
            <path v-for="d in ICONS[item.level]" :key="d" :d="d" />
          </svg>
          <span class="cf-status__label">{{ t(item.labelKey) }}</span>
          <span class="cf-sr-only">{{ t(`status.level.${item.level}`) }}. {{ t(item.detailKey) }}</span>
        </button>
      </li>
    </ul>

    <section
      v-if="openItem"
      id="cf-status-detail"
      ref="detail"
      data-test="status-detail"
      class="cf-status__detail"
      :data-level="openItem.level"
      :aria-label="t('status.details')"
      tabindex="-1"
      @keydown.esc.stop="close"
    >
      <header class="cf-status__detail-head">
        <span class="cf-status__detail-title">
          {{ t(openItem.labelKey) }}
          <span class="cf-status__level">{{ t(`status.level.${openItem.level}`) }}</span>
        </span>
        <button type="button" class="cf-icon-btn" :aria-label="t('status.closeDetail')" @click="close">
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </header>
      <p class="cf-status__detail-text">{{ t(openItem.detailKey) }}</p>
      <button
        v-if="openItem.action"
        type="button"
        data-test="status-action"
        class="cf-btn cf-btn--primary"
        @click="emit('action', openItem.action)"
      >
        {{ t(`action.${openItem.action}`) }}
      </button>
    </section>
  </footer>
</template>

<style scoped>
.cf-status {
  position: relative;
  display: flex;
  align-items: center;
  height: var(--cf-statusbar-h);
  padding: 0 4px;
  border-top: 1px solid var(--cf-border);
  background: var(--cf-panel);
}

.cf-status__list {
  display: flex;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cf-status__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--cf-radius);
  background: transparent;
  cursor: pointer;
}

.cf-status__item:hover,
.cf-status__item[aria-expanded='true'] {
  background: var(--cf-hover);
}

[data-level='ok'] > .cf-status__icon,
.cf-status__detail[data-level='ok'] .cf-status__level {
  color: var(--cf-ok);
}

[data-level='warn'] > .cf-status__icon,
.cf-status__detail[data-level='warn'] .cf-status__level {
  color: var(--cf-warn);
}

[data-level='error'] > .cf-status__icon,
.cf-status__detail[data-level='error'] .cf-status__level {
  color: var(--cf-error);
}

[data-level='off'] > .cf-status__icon,
.cf-status__detail[data-level='off'] .cf-status__level {
  color: var(--cf-off);
}

.cf-status__detail {
  position: absolute;
  bottom: calc(var(--cf-statusbar-h) + 4px);
  left: 4px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--cf-gap);
  width: 300px;
  padding: 8px 12px 12px;
  border: 1px solid var(--cf-widget-border);
  border-radius: var(--cf-radius);
  background: var(--cf-widget);
  box-shadow: 0 4px 16px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.36));
}

.cf-status__detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  align-self: stretch;
}

.cf-status__detail-title {
  font-weight: 600;
}

.cf-status__level {
  margin-left: 6px;
  font-weight: 400;
}

.cf-status__detail-text {
  margin: 0;
}
</style>
