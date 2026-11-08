<script setup lang="ts">
import type { PseudoState } from '@codeframe/core';
import { t } from '../../i18n';
import PropertySection from './PropertySection.vue';

const state = defineModel<PseudoState | null>({ required: true });

const OPTIONS: { value: PseudoState | null; key: string }[] = [
  { value: null, key: 'none' },
  { value: 'hover', key: 'hover' },
  { value: 'focus', key: 'focus' },
  { value: 'active', key: 'active' },
];
</script>

<template>
  <PropertySection id="states" :title="t('section.states')">
    <div class="cf-segmented" role="group" :aria-label="t('states.label')">
      <button
        v-for="o in OPTIONS"
        :key="o.key"
        type="button"
        class="cf-segmented__option"
        :data-test="`state-${o.key}`"
        :aria-pressed="state === o.value"
        @click="state = o.value"
      >
        {{ t(`states.${o.key}`) }}
      </button>
    </div>
    <p class="cf-muted-note">{{ state ? t('states.forced', { state: t(`states.${state}`) }) : t('states.hint') }}</p>
  </PropertySection>
</template>

<style scoped>
.cf-segmented {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 2px;
  border: 1px solid var(--cf-input-border);
  border-radius: calc(var(--cf-radius) + 2px);
}

.cf-segmented__option {
  height: var(--cf-control-h);
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: var(--cf-radius);
  background: transparent;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cf-segmented__option:hover {
  background: var(--cf-hover);
}

.cf-segmented__option[aria-pressed='true'] {
  background: var(--cf-accent);
  color: var(--cf-on-accent);
  font-weight: 600;
}
</style>
