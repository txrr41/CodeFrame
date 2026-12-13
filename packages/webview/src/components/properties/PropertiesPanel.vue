<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import type { EditOp, InspectData, NodeInfo, NodeRef, PseudoState, SourceEntry, StyleProp } from '@codeframe/core';
import { scopeTargets } from '@codeframe/edit-engine/scope';
import { t } from '../../i18n';
import type { EditFailureInfo, OverriddenInfo, PendingAsk, UnusedImport } from '../../selection-inspect';
import AppearanceSection from './AppearanceSection.vue';
import ClassesSection from './ClassesSection.vue';
import EditNotice from './EditNotice.vue';
import { INSPECT_REVISION } from './fields/draft';
import LayoutSection from './LayoutSection.vue';
import PropsSection from './PropsSection.vue';
import ScopeBar from './ScopeBar.vue';
import StructureSection from './StructureSection.vue';
import SizeSection from './SizeSection.vue';
import SpacingSection from './SpacingSection.vue';
import StatesSection from './StatesSection.vue';
import TypographySection from './TypographySection.vue';

const props = defineProps<{
  node: NodeRef | null;
  entries: Record<string, SourceEntry>;
  /** Last `cf:inspected` for the selected node; null while the runtime has not answered. */
  data: InspectData | null;
  /** `describe` reply for the selected node. */
  info: NodeInfo | null;
  /** `describe` replies for the node's own id and its use site, by id (absent: not described yet). */
  infos?: Record<string, NodeInfo | null>;
  failure: EditFailureInfo | null;
  /** The last style edit was saved but another rule wins. */
  overridden?: OverriddenInfo | null;
  /** What held ops wait for (v-for item, component with more than one use); null when none. */
  ask: PendingAsk | null;
  /** An import the last structure edit left unused (shown even without a selection). */
  unusedImport?: UnusedImport | null;
  /** A sibling in the same file to move next to, up / down. */
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}>();
const state = defineModel<PseudoState | null>('state', { required: true });
const emit = defineEmits<{
  edit: [op: EditOp];
  confirmPending: [];
  cancelPending: [];
  dismissFailure: [];
  dismissOverridden: [];
  removeImport: [];
  dismissUnusedImport: [];
  move: [dir: 'up' | 'down'];
  openCode: [id: string];
}>();

/** Where an edit can land (spec 7.2.1); the first one is the default. */
const targets = computed(() => (props.node ? scopeTargets(props.node, props.entries) : []));
/**
 * Id of the target picked in the scope bar; null is the default. Back to the default on a new selection
 * or when that target is no longer offered (it never comes back by itself).
 */
const chosenId = defineModel<string | null>('chosenId', { default: null });
watch(
  () => props.node?.key,
  () => (chosenId.value = null),
);
watch(targets, (list) => {
  if (chosenId.value !== null && !list.some((t) => t.id === chosenId.value)) chosenId.value = null;
});
/** Where ops land. */
const target = computed(() => targets.value.find((t) => t.id === chosenId.value) ?? targets.value[0] ?? null);
/** The class attribute of the target template: only its tokens can be removed. Null until described. */
const targetInfo = computed(() => (target.value ? (props.infos?.[target.value.id] ?? null) : null));
/** The other template of the node (own template when the target is the use site, and the reverse). */
const otherInfo = computed(() => {
  const n = props.node;
  const other = [n?.ownId, n?.useIds[0]].find((id) => id && id !== target.value?.id);
  return other ? (props.infos?.[other] ?? null) : null;
});
/** A component use with no template of its own in the map (Vuetify, a library). */
const fromLibrary = computed(() => {
  const n = props.node;
  if (!n || n.ownId) return false;
  const use = n.useIds[0] ? props.entries[n.useIds[0]] : undefined;
  return !!use && use.kind === 'component';
});

/** The scope bar works with indexes. */
const chosen = computed({
  get: () => Math.max(0, targets.value.findIndex((t) => t.id === target.value?.id)),
  set: (i: number) => (chosenId.value = i === 0 ? null : (targets.value[i]?.id ?? null)),
});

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

    <EditNotice
      v-if="!node && (unusedImport || failure)"
      :node="null"
      :entries="entries"
      :info="null"
      :components="[]"
      :failure="failure"
      :ask="null"
      :unused-import="unusedImport"
      @remove-import="emit('removeImport')"
      @dismiss-unused-import="emit('dismissUnusedImport')"
      @dismiss="emit('dismissFailure')"
    />

    <template v-if="node">
      <EditNotice
        :node="node"
        :entries="entries"
        :info="info"
        :components="data?.components ?? []"
        :owner="data?.owner ?? null"
        :failure="failure"
        :overridden="overridden ?? null"
        :ask="ask"
        :unused-import="unusedImport ?? null"
        @remove-import="emit('removeImport')"
        @dismiss-unused-import="emit('dismissUnusedImport')"
        @confirm="emit('confirmPending')"
        @cancel="emit('cancelPending')"
        @dismiss="emit('dismissFailure')"
        @dismiss-overridden="emit('dismissOverridden')"
        @edit="emit('edit', $event)"
        @open-code="emit('openCode', $event)"
      />
      <p v-if="!target" class="cf-panel__empty">{{ t('properties.noTarget') }}</p>
      <p v-else-if="!data" class="cf-panel__empty" role="status">{{ t('properties.loading') }}</p>
      <div v-else class="cf-properties__sections">
        <ScopeBar v-model="chosen" :targets="targets" />
        <StructureSection :node="node" :entries="entries" :can-move-up="canMoveUp ?? false" :can-move-down="canMoveDown ?? false" @edit="emit('edit', $event)" @move="emit('move', $event)" />
        <StatesSection v-model="state" />
        <PropsSection :components="data.components" @prop="setProp" />
        <LayoutSection :styles="data.styles" :parent-display="data.parent?.display ?? null" @style="setStyle" />
        <SpacingSection :styles="data.styles" @style="setStyle" />
        <SizeSection :styles="data.styles" @style="setStyle" />
        <AppearanceSection :styles="data.styles" @style="setStyle" />
        <TypographySection :styles="data.styles" @style="setStyle" />
        <ClassesSection
          :classes="data.classes"
          :removable="targetInfo?.staticClasses ?? []"
          :component-classes="otherInfo?.staticClasses ?? []"
          :dynamic="!!(targetInfo?.dynamicClass || otherInfo?.dynamicClass)"
          :library="fromLibrary"
          @add="setClass('addClass', $event)"
          @remove="setClass('removeClass', $event)"
        />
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
