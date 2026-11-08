<script setup lang="ts">
import type { InspectData, StyleProp } from '@codeframe/core';
import { t } from '../../i18n';
import ColorField from './fields/ColorField.vue';
import NumberField from './fields/NumberField.vue';
import SelectField from './fields/SelectField.vue';
import TextField from './fields/TextField.vue';
import PropertySection from './PropertySection.vue';

defineProps<{ styles: InspectData['styles'] }>();
const emit = defineEmits<{ style: [property: StyleProp, value: string | null] }>();

const WEIGHTS = ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
const ALIGNS = ['start', 'left', 'center', 'right', 'end', 'justify'];
</script>

<template>
  <PropertySection id="typography" :title="t('section.typography')">
    <label class="cf-row">
      <span class="cf-row__label">{{ t('style.font-family') }}</span>
      <TextField data-test="style-font-family" :model-value="styles['font-family']" :label="t('style.font-family')" @commit="emit('style', 'font-family', $event || null)" />
    </label>
    <div class="cf-pairs">
      <NumberField data-test="style-font-size" :min="0" :model-value="styles['font-size']" :label="t('style.font-size')" :short="t('short.font-size')" @commit="emit('style', 'font-size', $event)" />
      <SelectField data-test="style-font-weight" :model-value="styles['font-weight']" :label="t('style.font-weight')" :options="WEIGHTS" @commit="emit('style', 'font-weight', $event)" />
      <NumberField
        data-test="style-line-height"
        unit=""
        :step="0.1"
        :model-value="styles['line-height']"
        :label="t('style.line-height')"
        :short="t('short.line-height')"
        @commit="emit('style', 'line-height', $event)"
      />
      <NumberField
        data-test="style-letter-spacing"
        :step="0.1"
        :model-value="styles['letter-spacing']"
        :label="t('style.letter-spacing')"
        :short="t('short.letter-spacing')"
        @commit="emit('style', 'letter-spacing', $event)"
      />
    </div>
    <label class="cf-row">
      <span class="cf-row__label">{{ t('style.text-align') }}</span>
      <SelectField data-test="style-text-align" :model-value="styles['text-align']" :label="t('style.text-align')" :options="ALIGNS" @commit="emit('style', 'text-align', $event)" />
    </label>
    <div class="cf-row">
      <span class="cf-row__label" aria-hidden="true">{{ t('style.color') }}</span>
      <ColorField data-test="style-color" :model-value="styles.color" :label="t('style.color')" @commit="emit('style', 'color', $event)" />
    </div>
  </PropertySection>
</template>
