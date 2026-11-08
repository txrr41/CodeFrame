<script setup lang="ts">
import type { InspectData, StyleProp } from '@codeframe/core';
import { t } from '../../i18n';
import NumberField from './fields/NumberField.vue';
import PropertySection from './PropertySection.vue';

defineProps<{ styles: InspectData['styles'] }>();
const emit = defineEmits<{ style: [property: StyleProp, value: string | null] }>();

const ROWS: [StyleProp, StyleProp][] = [
  ['width', 'height'],
  ['min-width', 'min-height'],
  ['max-width', 'max-height'],
];
</script>

<template>
  <PropertySection id="size" :title="t('section.size')">
    <div class="cf-pairs">
      <template v-for="row in ROWS" :key="row[0]">
        <NumberField
          v-for="p in row"
          :key="p"
          :min="0"
          :data-test="`style-${p}`"
          :model-value="styles[p]"
          :label="t(`style.${p}`)"
          :short="t(`short.${p}`)"
          @commit="emit('style', p, $event)"
        />
      </template>
    </div>
  </PropertySection>
</template>
