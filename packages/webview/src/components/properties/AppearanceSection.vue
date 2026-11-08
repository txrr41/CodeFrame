<script setup lang="ts">
import { ref } from 'vue';
import type { InspectData, StyleProp } from '@codeframe/core';
import { t } from '../../i18n';
import ColorField from './fields/ColorField.vue';
import NumberField from './fields/NumberField.vue';
import SelectField from './fields/SelectField.vue';
import LockButton from './LockButton.vue';
import PropertySection from './PropertySection.vue';

defineProps<{ styles: InspectData['styles'] }>();
const emit = defineEmits<{ style: [property: StyleProp, value: string | null] }>();

const RADII: StyleProp[] = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius'];
const WIDTHS: StyleProp[] = ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'];
const BORDER_STYLES = ['none', 'solid', 'dashed', 'dotted', 'double'];

const radiusLock = ref(false);
const widthLock = ref(false);

/** With a lock on, one field sets every corner (or side): one op each. */
function commitGroup(group: StyleProp[], locked: boolean, property: StyleProp, value: string | null) {
  for (const p of locked ? group : [property]) emit('style', p, value);
}
</script>

<template>
  <PropertySection id="appearance" :title="t('section.appearance')">
    <div class="cf-row">
      <span class="cf-row__label" aria-hidden="true">{{ t('style.background-color') }}</span>
      <ColorField
        data-test="style-background-color"
        :model-value="styles['background-color']"
        :label="t('style.background-color')"
        @commit="emit('style', 'background-color', $event)"
      />
    </div>
    <div class="cf-row">
      <span class="cf-row__label" aria-hidden="true">{{ t('style.opacity') }}</span>
      <NumberField data-test="style-opacity" unit="" :step="0.1" :min="0" :model-value="styles.opacity" :label="t('style.opacity')" @commit="emit('style', 'opacity', $event)" />
    </div>

    <div class="cf-subhead">
      <span>{{ t('appearance.radius') }}</span>
      <LockButton v-model="radiusLock" data-test="lock-radius" :label="t('appearance.lockRadius')" />
    </div>
    <div class="cf-pairs">
      <NumberField
        v-for="p in RADII"
        :key="p"
        :min="0"
        :data-test="`style-${p}`"
        :model-value="styles[p]"
        :label="t(`style.${p}`)"
        :short="t(`short.${p}`)"
        @commit="commitGroup(RADII, radiusLock, p, $event)"
      />
    </div>

    <div class="cf-subhead">
      <span>{{ t('appearance.border') }}</span>
      <LockButton v-model="widthLock" data-test="lock-border-width" :label="t('appearance.lockBorder')" />
    </div>
    <div class="cf-pairs">
      <NumberField
        v-for="p in WIDTHS"
        :key="p"
        :min="0"
        :data-test="`style-${p}`"
        :model-value="styles[p]"
        :label="t(`style.${p}`)"
        :short="t(`short.${p}`)"
        @commit="commitGroup(WIDTHS, widthLock, p, $event)"
      />
    </div>
    <label class="cf-row">
      <span class="cf-row__label">{{ t('style.border-style') }}</span>
      <SelectField
        data-test="style-border-style"
        :model-value="styles['border-style']"
        :label="t('style.border-style')"
        :options="BORDER_STYLES"
        @commit="emit('style', 'border-style', $event)"
      />
    </label>
    <div class="cf-row">
      <span class="cf-row__label" aria-hidden="true">{{ t('style.border-color') }}</span>
      <ColorField data-test="style-border-color" :model-value="styles['border-color']" :label="t('style.border-color')" @commit="emit('style', 'border-color', $event)" />
    </div>
  </PropertySection>
</template>
