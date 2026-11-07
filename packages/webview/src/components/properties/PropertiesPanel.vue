<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import type { EditOp, InspectData, NodeRef, PseudoState, SourceEntry, StyleProp } from '@codeframe/core';
import { scopeTargets } from '@codeframe/edit-engine/scope';
import { t } from '../../i18n';
import AppearanceSection from './AppearanceSection.vue';
import ClassesSection from './ClassesSection.vue';
import { INSPECT_REVISION } from './fields/draft';
import LayoutSection from './LayoutSection.vue';
import PropsSection from './PropsSection.vue';
import SizeSection from './SizeSection.vue';
import SpacingSection from './SpacingSection.vue';
import StatesSection from './StatesSection.vue';
import TypographySection from './TypographySection.vue';

const props = defineProps<{
  node: NodeRef | null;
  entries: Record<string, SourceEntry>;
  /** Last `cf:inspected` for the selected node; null while the runtime has not answered. */
  data: InspectData | null;
}>();
const state = defineModel<PseudoState | null>('state', { required: true });
const emit = defineEmits<{ edit: [op: EditOp] }>();

/** Where ops land: the default target (the instance when there is a use site). Task 10 lets the user pick another. */
const target = computed(() => (props.node ? (scopeTargets(props.node, props.entries)[0] ?? null) : null));

const revision = ref(0);
provide(INSPECT_REVISION, revision);
watch(
  () => props.data,
  () => revision.value++,
);

function setStyle(property: StyleProp, value: string | null) {
  if (target.value) emit('edit', { kind: 'setStyle', id: target.value.id, property, value, state: state.value });
}

function setClass(kind: 'addClass' | 'removeClass', className: string) {
  if (target.value) emit('edit', { kind, id: target.value.id, className });
}

/** Props always go to the component's use site, whose id the runtime reports. */
function setProp(id: string, name: string, value: string | number | boolean | null) {
  emit('edit', { kind: 'setProp', id, name, value });
}
</script>

<template>
  <aside class="cf-panel cf-properties" data-test="properties" :aria-label="t('properties.label')">
    <div class="cf-properties__header"><slot name="header" /></div>

    <template v-if="node">
      <p v-if="!target" class="cf-panel__empty">{{ t('properties.noTarget') }}</p>
      <p v-else-if="!data" class="cf-panel__empty" role="status">{{ t('properties.loading') }}</p>
      <div v-else class="cf-properties__sections">
        <StatesSection v-model="state" />
        <PropsSection :components="data.components" @prop="setProp" />
        <LayoutSection :styles="data.styles" @style="setStyle" />
        <SpacingSection :styles="data.styles" @style="setStyle" />
        <SizeSection :styles="data.styles" @style="setStyle" />
        <AppearanceSection :styles="data.styles" @style="setStyle" />
        <TypographySection :styles="data.styles" @style="setStyle" />
        <ClassesSection :classes="data.classes" @add="setClass('addClass', $event)" @remove="setClass('removeClass', $event)" />
      </div>
    </template>
  </aside>
</template>

<style scoped>
.cf-properties {
  border-left: 1px solid var(--cf-border);
  overflow: auto;
}

.cf-properties__header,
.cf-properties__sections {
  flex: none;
}

.cf-properties__sections {
  display: flex;
  flex-direction: column;
  padding-bottom: 12px;
}
</style>
