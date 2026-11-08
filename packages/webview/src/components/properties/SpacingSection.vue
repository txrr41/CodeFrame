<script setup lang="ts">
import { ref } from 'vue';
import type { InspectData, StyleProp } from '@codeframe/core';
import { t } from '../../i18n';
import NumberField from './fields/NumberField.vue';
import LockButton from './LockButton.vue';
import PropertySection from './PropertySection.vue';

type Box = 'margin' | 'padding';
type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

defineProps<{ styles: InspectData['styles'] }>();
const emit = defineEmits<{ style: [property: StyleProp, value: string | null] }>();

const locks = ref<Record<Box, boolean>>({ margin: false, padding: false });

const prop = (box: Box, side: Side) => `${box}-${side}` as StyleProp;

/** With the lock on, one side sets all four (four ops, one per side). */
function commit(box: Box, side: Side, value: string | null) {
  for (const s of locks.value[box] ? SIDES : [side]) emit('style', prop(box, s), value);
}
</script>

<template>
  <PropertySection id="spacing" :title="t('section.spacing')">
    <div class="cf-box cf-box--margin">
      <span class="cf-box__label">{{ t('spacing.margin') }}</span>
      <LockButton v-model="locks.margin" class="cf-box__lock" data-test="lock-margin" :label="t('spacing.lockMargin')" />
      <NumberField
        v-for="side in SIDES"
        :key="side"
        :class="`cf-box__${side}`"
        :data-test="`style-${prop('margin', side)}`"
        :model-value="styles[prop('margin', side)]"
        :label="t(`style.${prop('margin', side)}`)"
        @commit="commit('margin', side, $event)"
      />

      <div class="cf-box cf-box--padding">
        <span class="cf-box__label">{{ t('spacing.padding') }}</span>
        <LockButton v-model="locks.padding" class="cf-box__lock" data-test="lock-padding" :label="t('spacing.lockPadding')" />
        <NumberField
          v-for="side in SIDES"
          :key="side"
          :class="`cf-box__${side}`"
          :data-test="`style-${prop('padding', side)}`"
          :min="0"
          :model-value="styles[prop('padding', side)]"
          :label="t(`style.${prop('padding', side)}`)"
          @commit="commit('padding', side, $event)"
        />
        <span class="cf-box__content" aria-hidden="true" />
      </div>
    </div>
  </PropertySection>
</template>

<style scoped>
/* Box model: margin around padding around the content, one field per side, like the browser devtools. */
.cf-box {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) 52px;
  grid-template-rows: var(--cf-control-h) auto auto auto;
  grid-template-areas:
    'label label lock'
    '. top .'
    'left center right'
    '. bottom .';
  align-items: center;
  justify-items: center;
  gap: 4px;
  padding: 4px 6px 6px;
  border: 1px dashed var(--cf-input-border);
  border-radius: var(--cf-radius);
}

.cf-box--padding {
  grid-area: center;
  width: 100%;
  border-style: solid;
  background: var(--cf-hover);
}

.cf-box__label {
  grid-area: label;
  justify-self: start;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--cf-muted);
}

.cf-box__lock {
  grid-area: lock;
  justify-self: end;
}

.cf-box__top {
  grid-area: top;
}

.cf-box__right {
  grid-area: right;
}

.cf-box__bottom {
  grid-area: bottom;
}

.cf-box__left {
  grid-area: left;
}

.cf-box__content {
  grid-area: center;
  width: 100%;
  min-width: 16px;
  height: 18px;
  border: 1px solid var(--cf-input-border);
  border-radius: 2px;
}

.cf-box :deep(.cf-field) {
  width: 52px;
}

.cf-box :deep(.cf-field__input) {
  text-align: center;
}
</style>
