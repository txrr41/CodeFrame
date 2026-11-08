<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { ScopeTarget } from '@codeframe/edit-engine/scope';
import { componentName, confirmedComponents } from '../../confirmations';
import { t } from '../../i18n';

const props = defineProps<{ targets: ScopeTarget[] }>();
/** Index of the chosen target in `targets`. */
const chosen = defineModel<number>({ required: true });

/** Target waiting for the "changes N uses" confirmation. */
const asking = ref<number | null>(null);
watch(
  () => props.targets,
  () => (asking.value = null),
);
const confirmButton = ref<HTMLButtonElement | null>(null);

function label(target: ScopeTarget): string {
  if (target.scope === 'instance') return t('scope.instance');
  const name = componentName(target.file);
  return target.usages > 1 ? t('scope.component', { name, count: target.usages }) : t('scope.componentOne', { name });
}

/** Only worth showing when there is a choice or the edit reaches more than one use. */
const shown = computed(() => props.targets.length > 1 || (props.targets[0]?.usages ?? 0) > 1);
const question = computed(() => {
  const target = asking.value === null ? undefined : props.targets[asking.value];
  return target ? t('scope.confirm', { name: componentName(target.file), count: target.usages }) : null;
});

function pick(index: number) {
  const target = props.targets[index];
  if (!target || index === chosen.value) {
    asking.value = null;
    return;
  }
  if (target.usages > 1 && !confirmedComponents.has(target.file)) {
    asking.value = index;
    // The answer is the next step: take the focus there.
    void nextTick(() => confirmButton.value?.focus());
  } else {
    asking.value = null;
    chosen.value = index;
  }
}

function confirm() {
  const index = asking.value;
  const target = index === null ? undefined : props.targets[index];
  asking.value = null;
  if (!target || index === null) return;
  confirmedComponents.add(target.file);
  chosen.value = index;
}
</script>

<template>
  <div v-if="shown" class="cf-scope" data-test="scope">
    <div class="cf-scope__options" role="group" :aria-label="t('scope.label')">
      <button
        v-for="(target, i) in targets"
        :key="target.id"
        type="button"
        class="cf-scope__option"
        :data-test="`scope-${target.scope}`"
        :aria-pressed="i === chosen"
        @click="pick(i)"
      >
        {{ label(target) }}
      </button>
    </div>
    <!-- Polite live region present before the question, so screen readers announce it. -->
    <div aria-live="polite" data-test="scope-live">
      <div v-if="question" class="cf-scope__confirm" role="status" data-test="scope-confirm-box">
        <p class="cf-scope__question">{{ question }}</p>
        <div class="cf-scope__actions">
          <button ref="confirmButton" type="button" class="cf-btn cf-btn--primary" data-test="scope-confirm" @click="confirm">
            {{ t('scope.confirmYes', { count: targets[asking!]?.usages ?? 0 }) }}
          </button>
          <button type="button" class="cf-btn" data-test="scope-cancel" @click="asking = null">{{ t('notice.cancel') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cf-scope {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--cf-border);
}

.cf-scope__options {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cf-scope__option {
  min-height: var(--cf-control-h);
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: var(--cf-radius);
  background: transparent;
  color: var(--cf-fg);
  text-align: left;
  cursor: pointer;
}

.cf-scope__option:hover {
  background: var(--cf-hover);
}

.cf-scope__option[aria-pressed='true'] {
  border-color: var(--cf-accent);
  font-weight: 600;
}

.cf-scope__confirm {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cf-scope__question {
  margin: 0;
}

.cf-scope__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
