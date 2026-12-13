<script setup lang="ts">
import { computed } from 'vue';
import type { InspectData, StyleProp } from '@codeframe/core';
import { t } from '../../i18n';
import NumberField from './fields/NumberField.vue';
import SelectField from './fields/SelectField.vue';
import TextField from './fields/TextField.vue';
import PropertySection from './PropertySection.vue';

const props = defineProps<{ styles: InspectData['styles']; /** Computed display of the parent; grid placement fields show for a grid parent. */ parentDisplay?: string | null }>();
const emit = defineEmits<{ style: [property: StyleProp, value: string | null] }>();

const DISPLAY = ['block', 'flex', 'grid', 'inline', 'inline-block', 'inline-flex', 'inline-grid', 'contents', 'none'];
const DIRECTION = ['row', 'row-reverse', 'column', 'column-reverse'];
const WRAP = ['nowrap', 'wrap', 'wrap-reverse'];
const JUSTIFY = ['normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly', 'start', 'end', 'stretch'];
const ALIGN = ['normal', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline', 'start', 'end'];

const isFlex = computed(() => /(^|-)flex$/.test(props.styles.display));
const isGrid = computed(() => /(^|-)grid$/.test(props.styles.display));
const inGrid = computed(() => /^(inline-)?grid$/.test(props.parentDisplay ?? ''));
</script>

<template>
  <PropertySection id="layout" :title="t('section.layout')">
    <label class="cf-row">
      <span class="cf-row__label">{{ t('style.display') }}</span>
      <SelectField data-test="style-display" :model-value="styles.display" :label="t('style.display')" :options="DISPLAY" @commit="emit('style', 'display', $event)" />
    </label>

    <template v-if="inGrid">
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.grid-column') }}</span>
        <TextField data-test="style-grid-column" mono :model-value="styles['grid-column']" :label="t('style.grid-column')" @commit="emit('style', 'grid-column', $event || null)" />
      </label>
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.grid-row') }}</span>
        <TextField data-test="style-grid-row" mono :model-value="styles['grid-row']" :label="t('style.grid-row')" @commit="emit('style', 'grid-row', $event || null)" />
      </label>
    </template>

    <template v-if="isFlex">
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.flex-direction') }}</span>
        <SelectField
          data-test="style-flex-direction"
          :model-value="styles['flex-direction']"
          :label="t('style.flex-direction')"
          :options="DIRECTION"
          @commit="emit('style', 'flex-direction', $event)"
        />
      </label>
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.flex-wrap') }}</span>
        <SelectField data-test="style-flex-wrap" :model-value="styles['flex-wrap']" :label="t('style.flex-wrap')" :options="WRAP" @commit="emit('style', 'flex-wrap', $event)" />
      </label>
    </template>

    <template v-if="isGrid">
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.grid-template-columns') }}</span>
        <TextField
          data-test="style-grid-template-columns"
          mono
          :model-value="styles['grid-template-columns']"
          :label="t('style.grid-template-columns')"
          @commit="emit('style', 'grid-template-columns', $event || null)"
        />
      </label>
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.grid-template-rows') }}</span>
        <TextField
          data-test="style-grid-template-rows"
          mono
          :model-value="styles['grid-template-rows']"
          :label="t('style.grid-template-rows')"
          @commit="emit('style', 'grid-template-rows', $event || null)"
        />
      </label>
    </template>

    <template v-if="isFlex || isGrid">
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.justify-content') }}</span>
        <SelectField
          data-test="style-justify-content"
          :model-value="styles['justify-content']"
          :label="t('style.justify-content')"
          :options="JUSTIFY"
          @commit="emit('style', 'justify-content', $event)"
        />
      </label>
      <label class="cf-row">
        <span class="cf-row__label">{{ t('style.align-items') }}</span>
        <SelectField data-test="style-align-items" :model-value="styles['align-items']" :label="t('style.align-items')" :options="ALIGN" @commit="emit('style', 'align-items', $event)" />
      </label>
      <div class="cf-pairs">
        <NumberField data-test="style-row-gap" :model-value="styles['row-gap']" :label="t('style.row-gap')" :short="t('short.row-gap')" @commit="emit('style', 'row-gap', $event)" />
        <NumberField
          data-test="style-column-gap"
          :model-value="styles['column-gap']"
          :label="t('style.column-gap')"
          :short="t('short.column-gap')"
          @commit="emit('style', 'column-gap', $event)"
        />
      </div>
      <div class="cf-row">
        <span class="cf-row__label" aria-hidden="true">{{ t('style.gap') }}</span>
        <NumberField data-test="style-gap" :model-value="styles.gap" :label="t('style.gap')" @commit="emit('style', 'gap', $event)" />
      </div>
    </template>
  </PropertySection>
</template>
