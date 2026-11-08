<script setup lang="ts">
import type { HistoryState, Mode } from '@codeframe/core';
import { t } from '../i18n';
import { shortcutText } from '../platform';

defineProps<{ mode: Mode; page: string | null; history: HistoryState }>();
const emit = defineEmits<{ 'update:mode': [mode: Mode]; undo: []; redo: [] }>();
</script>

<template>
  <header class="cf-topbar" :aria-label="t('topbar.label')">
    <div class="cf-topbar__brand">
      <svg class="cf-topbar__logo" viewBox="0 0 16 16" aria-hidden="true">
        <rect x="0.5" y="0.5" width="15" height="15" rx="3" />
        <path d="M5 4.5v7M11 4.5v7M3.5 6.5h9M3.5 9.5h9" />
      </svg>
      <span class="cf-topbar__name">{{ t('brand') }}</span>
    </div>

    <div class="cf-topbar__page">
      <span class="cf-topbar__page-label">{{ t('topbar.page') }}</span>
      <span class="cf-mono cf-topbar__page-value">{{ page ?? t('topbar.noPage') }}</span>
    </div>

    <div class="cf-topbar__history" role="group" :aria-label="t('history.label')">
      <button
        type="button"
        data-test="undo"
        class="cf-icon-btn"
        :disabled="!history.canUndo"
        :aria-label="t('history.undo')"
        :title="history.undoLabel ? t('history.undoLabel', { label: history.undoLabel, keys: shortcutText('undo') }) : t('history.nothingToUndo')"
        aria-keyshortcuts="Control+Z Meta+Z"
        @click="emit('undo')"
      >
        <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>
      </button>
      <button
        type="button"
        data-test="redo"
        class="cf-icon-btn"
        :disabled="!history.canRedo"
        :aria-label="t('history.redo')"
        :title="history.redoLabel ? t('history.redoLabel', { label: history.redoLabel, keys: shortcutText('redo') }) : t('history.nothingToRedo')"
        aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
        @click="emit('redo')"
      >
        <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5" /><path d="M20 9H9a5 5 0 0 0 0 10h3" /></svg>
      </button>
    </div>

    <div class="cf-topbar__modes" role="group" :aria-label="t('mode.label')">
      <button
        type="button"
        data-test="mode-navigate"
        class="cf-topbar__mode"
        :aria-pressed="mode === 'navigate'"
        :title="t('mode.navigateHint')"
        aria-keyshortcuts="E"
        @click="emit('update:mode', 'navigate')"
      >
        <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 7-6 2-2 6z" /></svg>
        <span>{{ t('mode.navigate') }}</span>
      </button>
      <button
        type="button"
        data-test="mode-edit"
        class="cf-topbar__mode"
        :aria-pressed="mode === 'edit'"
        :title="t('mode.editHint')"
        aria-keyshortcuts="E"
        @click="emit('update:mode', 'edit')"
      >
        <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 3" />
          <path d="M12 9v6M9 12h6" />
        </svg>
        <span>{{ t('mode.edit') }}</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.cf-topbar {
  display: flex;
  align-items: center;
  gap: 16px;
  height: var(--cf-topbar-h);
  padding: 0 12px;
  border-bottom: 1px solid var(--cf-border);
  background: var(--cf-panel);
}

.cf-topbar__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(var(--cf-side-w) - 12px);
  flex: none;
}

.cf-topbar__logo {
  width: 16px;
  height: 16px;
  fill: var(--cf-accent);
  stroke: var(--cf-on-accent);
  stroke-width: 1.2;
}

.cf-topbar__name {
  font-weight: 600;
}

.cf-topbar__page {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.cf-topbar__page-label {
  color: var(--cf-muted);
}

.cf-topbar__page-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cf-topbar__history {
  display: inline-flex;
  gap: 2px;
}

.cf-topbar__history .cf-icon-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.cf-topbar__history .cf-icon-btn:disabled:hover {
  background: transparent;
}

.cf-topbar__modes {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--cf-border);
  border-radius: calc(var(--cf-radius) + 2px);
}

.cf-topbar__mode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--cf-control-h);
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--cf-radius);
  background: transparent;
  cursor: pointer;
}

.cf-topbar__mode:hover {
  background: var(--cf-hover);
}

.cf-topbar__mode[aria-pressed='true'] {
  background: var(--cf-accent);
  color: var(--cf-on-accent);
}
</style>
