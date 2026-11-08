<script setup lang="ts">
import type { InspectData, PropInfo } from '@codeframe/core';
import { t } from '../../i18n';
import NumberField from './fields/NumberField.vue';
import TextField from './fields/TextField.vue';
import PropertySection from './PropertySection.vue';

defineProps<{ components: InspectData['components'] }>();
const emit = defineEmits<{ prop: [id: string, name: string, value: string | number | boolean | null] }>();

const READ_ONLY: PropInfo['type'][] = ['array', 'object', 'function'];

/** Number props: the field accepts only plain numbers; empty removes the attribute. */
function commitNumber(id: string, name: string, text: string | null) {
  emit('prop', id, name, text === null ? null : Number(text));
}

/**
 * Sends the new value, then puts the switch back on the inspected one: only a re-inspect after a
 * successful edit changes it, so a failed edit never leaves it showing a value the code does not have.
 */
function toggle(e: Event, id: string, prop: PropInfo) {
  const box = e.target as HTMLInputElement;
  emit('prop', id, prop.name, box.checked);
  box.checked = prop.value === true;
}

const shown = (v: PropInfo['value']) => (v === null ? '' : String(v));
</script>

<template>
  <PropertySection v-if="components.length" id="props" :title="t('section.props')">
    <div v-for="c in components" :key="c.id" class="cf-props">
      <h4 class="cf-props__component cf-mono">{{ c.name }}</h4>
      <p v-if="!c.props.length" class="cf-muted-note">{{ t('props.empty') }}</p>
      <div v-for="p in c.props" :key="p.name" class="cf-row">
        <span class="cf-row__label cf-mono" :title="p.name" aria-hidden="true">
          {{ p.name }}<span v-if="p.required" class="cf-props__required">*</span>
        </span>
        <label v-if="p.type === 'boolean'" class="cf-switch">
          <input
            type="checkbox"
            role="switch"
            :data-test="`prop-${c.id}-${p.name}`"
            :aria-label="p.name"
            :checked="p.value === true"
            @change="toggle($event, c.id, p)"
          />
          <span class="cf-switch__text">{{ p.value === true ? t('props.on') : t('props.off') }}</span>
        </label>
        <NumberField
          v-else-if="p.type === 'number'"
          unit=""
          numeric
          :data-test="`prop-${c.id}-${p.name}`"
          :model-value="shown(p.value)"
          :label="p.name"
          @commit="commitNumber(c.id, p.name, $event)"
        />
        <span v-else-if="READ_ONLY.includes(p.type)" class="cf-props__readonly" :data-test="`prop-${c.id}-${p.name}`">
          {{ t('props.readOnly', { type: p.type }) }}
        </span>
        <TextField v-else :data-test="`prop-${c.id}-${p.name}`" :model-value="shown(p.value)" :label="p.name" @commit="emit('prop', c.id, p.name, $event || null)" />
      </div>
    </div>
  </PropertySection>
</template>

<style scoped>
.cf-props {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cf-props + .cf-props {
  padding-top: 8px;
  border-top: 1px solid var(--cf-border);
}

.cf-props__component {
  margin: 0;
  font-size: var(--cf-font-size);
  font-weight: 600;
}

.cf-props__required {
  color: var(--cf-muted);
}

.cf-props__readonly {
  color: var(--cf-muted);
  font-style: italic;
}

.cf-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--cf-control-h);
  cursor: pointer;
}

.cf-switch input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--cf-accent);
}

.cf-switch__text {
  color: var(--cf-muted);
}
</style>
