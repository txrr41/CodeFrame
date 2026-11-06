<script setup lang="ts">
import type { StatusItem } from '@codeframe/core';
import { t } from '../i18n';

defineProps<{ item: StatusItem }>();
const emit = defineEmits<{ runDev: [] }>();
</script>

<template>
  <section class="cf-stopped" role="status" aria-labelledby="cf-stopped-title">
    <svg class="cf-icon cf-stopped__icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </svg>
    <template v-if="item.action === 'runDev'">
      <h2 id="cf-stopped-title" class="cf-stopped__title">{{ t('stopped.title') }}</h2>
      <p class="cf-stopped__body">{{ t('stopped.body') }}</p>
      <button type="button" data-test="run-dev" class="cf-btn cf-btn--primary" @click="emit('runDev')">
        <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l6-5-6-5M12 19h8" /></svg>
        {{ t('action.runDev') }}
      </button>
      <p class="cf-stopped__hint">{{ t('stopped.hint') }}</p>
    </template>
    <template v-else>
      <h2 id="cf-stopped-title" class="cf-stopped__title">{{ t('stopped.blockedTitle') }}</h2>
      <p class="cf-stopped__body">{{ t(item.detailKey) }}</p>
    </template>
  </section>
</template>

<style scoped>
.cf-stopped {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 100%;
  padding: 24px;
  text-align: center;
}

.cf-stopped__icon {
  width: 24px;
  height: 24px;
  color: var(--cf-error);
}

.cf-stopped__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.cf-stopped__body,
.cf-stopped__hint {
  margin: 0 0 8px;
  max-width: 420px;
  color: var(--cf-muted);
}

.cf-stopped__hint {
  margin: 4px 0 0;
  font-size: 12px;
}
</style>
