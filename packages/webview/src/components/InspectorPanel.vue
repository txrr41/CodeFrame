<script setup lang="ts">
import { computed, ref } from 'vue';
import type { NodeRef, SourceEntry } from '@codeframe/core';
import { t } from '../i18n';

const props = withDefaults(defineProps<{ node: NodeRef | null; entries: Record<string, SourceEntry>; loading: boolean; error?: boolean }>(), { error: false });
const emit = defineEmits<{ viewCode: [id: string] }>();

const viewButton = ref<HTMLButtonElement | null>(null);
/** The button is disabled (and blurred by the browser) while loading, so the opener cannot rely on activeElement. */
defineExpose({ focusViewCode: () => viewButton.value?.focus() });

/** Same rule as the runtime: the element's own id, else the outermost component use. */
const primaryId = computed(() => props.node?.ownId ?? props.node?.useIds[0] ?? null);
const entry = computed(() => (primaryId.value ? props.entries[primaryId.value] : undefined));

/** Component instances rooted at this element, when the element itself has its own id. */
const uses = computed(() =>
  props.node?.ownId === undefined ? [] : props.node.useIds.map((id) => props.entries[id]).filter((e): e is SourceEntry => !!e),
);

const flags = computed(() => {
  const e = entry.value;
  if (!e) return [];
  return (['inFor', 'inIf', 'inSlot'] as const).filter((f) => e[f]).map((f) => t(`flag.${f}`));
});
</script>

<template>
  <section class="cf-panel cf-inspector" data-test="inspector" aria-labelledby="cf-inspector-title">
    <h2 id="cf-inspector-title" class="cf-panel__title">{{ t('inspector.title') }}</h2>

    <p v-if="!node" class="cf-panel__empty">{{ t('inspector.empty') }}</p>

    <div v-else class="cf-inspector__body">
      <template v-if="entry">
        <dl class="cf-inspector__props">
          <dt>{{ t('inspector.name') }}</dt>
          <dd class="cf-mono">{{ entry.tag }}</dd>
          <dt>{{ t('inspector.type') }}</dt>
          <dd>{{ t(`kind.${entry.kind}`) }}</dd>
          <dt>{{ t('inspector.source') }}</dt>
          <dd class="cf-mono cf-inspector__path">{{ t('inspector.fileLine', { file: entry.file, line: entry.line }) }}</dd>
        </dl>

        <ul v-if="flags.length" class="cf-inspector__flags">
          <li v-for="f in flags" :key="f" class="cf-inspector__flag">
            <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 7.5h.01" />
            </svg>
            <span>{{ f }}</span>
          </li>
        </ul>

        <button
          type="button"
          ref="viewButton"
          data-test="view-code"
          class="cf-btn cf-btn--primary cf-inspector__view"
          :disabled="loading"
          :aria-busy="loading"
          @click="emit('viewCode', entry.id)"
        >
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>
          {{ loading ? t('code.loading') : t('code.view') }}
        </button>
        <p v-if="error" class="cf-inspector__error" role="status" data-test="code-error">
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3zM12 10v4M12 17h.01" /></svg>
          <span>{{ t('code.error') }}</span>
        </p>

        <div v-if="uses.length" class="cf-inspector__uses">
          <h3 class="cf-inspector__subtitle">{{ t('inspector.usedAt') }}</h3>
          <ul class="cf-inspector__use-list">
            <li v-for="u in uses" :key="u.id">
              <span class="cf-mono">{{ u.tag }}</span>
              <span class="cf-mono cf-inspector__path">{{ t('inspector.fileLine', { file: u.file, line: u.line }) }}</span>
            </li>
          </ul>
        </div>
      </template>

      <p v-else class="cf-panel__empty">{{ t('inspector.noSource') }}</p>
    </div>
  </section>
</template>

<style scoped>
.cf-inspector__error {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  margin: 0;
  color: var(--vscode-errorForeground, var(--cf-fg));
}

.cf-inspector {
  border-left: 1px solid var(--cf-border);
  overflow: auto;
}

.cf-inspector__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 12px 12px;
}

.cf-inspector__props {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 6px 8px;
  margin: 0;
}

.cf-inspector__props dt {
  color: var(--cf-muted);
}

.cf-inspector__props dd {
  margin: 0;
  min-width: 0;
}

.cf-inspector__path {
  overflow-wrap: anywhere;
  user-select: text;
}

.cf-inspector__flags {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cf-inspector__flag {
  display: flex;
  gap: 6px;
  align-items: flex-start;
}

.cf-inspector__flag .cf-icon {
  margin-top: 1px;
  color: var(--cf-warn);
}

.cf-inspector__view {
  align-self: flex-start;
}

.cf-inspector__subtitle {
  margin: 0 0 6px;
  font-size: var(--cf-font-size);
  font-weight: 600;
}

.cf-inspector__use-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cf-inspector__use-list li {
  display: flex;
  flex-direction: column;
}
</style>
