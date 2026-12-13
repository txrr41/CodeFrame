<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { EditOp, InspectData, NodeInfo, NodeRef, SourceEntry } from '@codeframe/core';
import { t, type MessageKey } from '../../i18n';
import { primaryId } from '../../ids';
import type { EditFailureInfo, OverriddenInfo, PendingAsk, UnusedImport } from '../../selection-inspect';

const props = defineProps<{
  /** Null when nothing is selected: only the unused-import notice shows then. */
  node: NodeRef | null;
  entries: Record<string, SourceEntry>;
  /** `describe` reply for the node's primary id. */
  info: NodeInfo | null;
  components: InspectData['components'];
  /** The component whose template holds the node (not only roots), from the runtime. */
  owner?: InspectData['owner'];
  failure: EditFailureInfo | null;
  /** A style edit was saved but another rule wins. */
  overridden?: OverriddenInfo | null;
  /** What held ops wait for; null when nothing is held. */
  ask: PendingAsk | null;
  /** An import the last structure edit left unused. */
  unusedImport?: UnusedImport | null;
}>();
const emit = defineEmits<{
  confirm: [];
  cancel: [];
  dismiss: [];
  dismissOverridden: [];
  removeImport: [];
  dismissUnusedImport: [];
  edit: [op: EditOp];
  openCode: [id: string];
}>();

type Notice = { kind: string; text: string; hint?: string; codeId?: string };

const mainId = computed(() => primaryId(props.node));

/** Why the engine refused a structure edit, by `detail` (reason `unsupported`). */
const STRUCTURE_DETAILS = new Set(['ifChain', 'crossFile', 'container', 'self', 'directive', 'component', 'noScriptSetup', 'nameTaken', 'inUse', 'empty', 'selfComponent', 'scope']);

/** The question about held ops: v-for and/or "changes the N uses". */
const askText = computed(() => {
  const a = props.ask;
  if (!a) return [];
  const lines: string[] = [];
  if (a.forItem) lines.push(t('notice.for'));
  if (a.scope) lines.push(t('scope.confirm', { name: a.scope.name, count: a.scope.count }));
  return lines;
});
const confirmLabel = computed(() => (props.ask?.scope ? t('scope.confirmYes', { count: props.ask.scope.count }) : t('notice.forConfirm')));

/** The edit is held right after Enter: move the focus to the answer. */
const confirmButton = ref<HTMLButtonElement | null>(null);
watch(
  () => props.ask,
  (ask, prev) => {
    if (ask && !prev) void nextTick(() => confirmButton.value?.focus());
  },
);

/** The component this node is the use of (its root), when the runtime reported it. */
const useComponent = computed(() => props.components.find((c) => c.id === props.node?.useIds[0]) ?? null);

/** The expression a dynamic text comes from: from the failed setText, else from `describe`. */
const textFailure = computed(() => {
  const f = props.failure;
  return f && f.reason === 'dynamic' && f.op.kind === 'setText' ? f : null;
});
const textExpression = computed(() => {
  if (textFailure.value?.detail) return textFailure.value.detail;
  const text = props.info?.text;
  return text?.source === 'interpolation' ? text.expression : null;
});

/**
 * `title`, `props.title` or `$props.title` naming a prop of the component whose template holds the node
 * (its owner, even when the node is not its root), else of the component this node is the root of.
 */
const textSource = computed(() => {
  const expr = textExpression.value?.trim();
  if (!expr) return null;
  const name = expr.replace(/^\$?props\./, '');
  const component = [props.owner ?? null, useComponent.value].find((c) => c?.props.some((p) => p.name === name));
  return component ? { name, id: component.id } : null;
});
const textProp = computed(() => textSource.value?.name ?? null);

/** Text typed in the canvas that could not be written in place: "Edit at the source" sends it to the prop. */
const sourceText = computed(() => (textFailure.value?.op.kind === 'setText' ? textFailure.value.op.text : null));

const pascal = (tag: string) => tag.replace(/(^|-)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase());

/** A component use whose own template is not in the map: it comes from a library. */
const library = computed(() => {
  const node = props.node;
  if (!node || node.ownId) return null;
  const use = node.useIds[0] ? props.entries[node.useIds[0]] : undefined;
  if (!use || use.kind !== 'component') return null;
  const name = pascal(use.tag);
  const local = Object.values(props.entries).some((e) => (e.file.split('/').pop() ?? '') === `${name}.vue`);
  return local ? null : { name, vuetify: /^v-|^V[A-Z]/.test(use.tag) };
});

const notices = computed<Notice[]>(() => {
  const out: Notice[] = [];
  const entry = mainId.value ? props.entries[mainId.value] : undefined;
  const info = props.info;

  if (info?.inIf ?? entry?.inIf) out.push({ kind: 'if', text: t('notice.if'), codeId: mainId.value });

  const expr = textExpression.value;
  if (expr) {
    if (textProp.value) out.push({ kind: 'text', text: t('notice.textProp', { name: textProp.value }), hint: sourceText.value === null ? t('notice.textPropHint') : undefined });
    else out.push({ kind: 'text', text: t('notice.textExpr', { expression: expr }), codeId: mainId.value });
  }

  if (info?.dynamicClass || info?.dynamicStyle) {
    const key = info.dynamicClass && info.dynamicStyle ? 'notice.dynamicBoth' : info.dynamicClass ? 'notice.dynamicClass' : 'notice.dynamicStyle';
    out.push({ kind: 'dynamic', text: t(key) });
  }

  if (library.value) out.push({ kind: 'library', text: library.value.vuetify ? t('notice.vuetify') : t('notice.library', { name: library.value.name }) });
  return out;
});

/** "Open in code" only for an element the map knows. */
const codeId = (id: string) => (props.entries[id] ? id : undefined);

/** A failed edit, unless the text notice above already explains it. */
const failureNotice = computed<Notice | null>(() => {
  const f = props.failure;
  if (!f || f === textFailure.value) return null;
  const file = props.entries[f.op.id]?.file ?? '';
  if (f.reason === 'unsupported' && f.detail === 'nochange') return { kind: 'failure', text: t('fail.nochange') };
  if (f.reason === 'unsupported' && f.detail && STRUCTURE_DETAILS.has(f.detail)) return { kind: 'failure', text: t(`fail.detail.${f.detail}` as MessageKey), codeId: codeId(f.op.id) };
  if (f.reason === 'unsupported' && f.detail === 'elements') return { kind: 'failure', text: t('fail.elements'), codeId: codeId(f.op.id) };
  if (f.reason === 'notFound' && f.op.kind === 'removeClass') return { kind: 'failure', text: t('fail.classNotOwned', { name: f.op.className }) };
  switch (f.reason) {
    case 'dirty':
      return { kind: 'failure', text: t('fail.dirty', { file }) };
    case 'stale':
    case 'notFound':
      return { kind: 'failure', text: t(`fail.${f.reason}`) };
    case 'dynamic':
      return { kind: 'failure', text: f.detail ? t('notice.textExpr', { expression: f.detail }) : t('fail.dynamic'), codeId: codeId(f.op.id) };
    default:
      return { kind: 'failure', text: t(`fail.${f.reason}`), codeId: codeId(f.op.id) };
  }
});

function editSource() {
  const src = textSource.value;
  if (src && sourceText.value !== null) emit('edit', { kind: 'setProp', id: src.id, name: src.name, value: sourceText.value });
}
</script>

<template>
  <div class="cf-notices" :class="{ 'cf-notices--filled': ask || notices.length || failureNotice || overridden || unusedImport }" data-test="notices">
    <!-- Polite live region present before the question, so screen readers announce it. -->
    <div aria-live="polite" class="cf-notices__live" data-test="notices-live">
      <div v-if="ask" class="cf-notice cf-notice--warn" role="status" data-test="notice-pending">
        <p v-for="line in askText" :key="line" class="cf-notice__text">{{ line }}</p>
        <div class="cf-notice__actions">
          <button ref="confirmButton" type="button" class="cf-btn cf-btn--primary" data-test="notice-pending-confirm" @click="emit('confirm')">
            {{ confirmLabel }}
          </button>
          <button type="button" class="cf-btn" data-test="notice-pending-cancel" @click="emit('cancel')">{{ t('notice.cancel') }}</button>
        </div>
      </div>
    </div>

    <div v-if="failureNotice" class="cf-notice cf-notice--error" role="alert" data-test="notice-failure">
      <p class="cf-notice__text">{{ failureNotice.text }}</p>
      <div class="cf-notice__actions">
        <button v-if="failureNotice.codeId" type="button" class="cf-btn" data-test="notice-open-code" @click="emit('openCode', failureNotice.codeId)">
          {{ t('notice.openCode') }}
        </button>
        <button type="button" class="cf-btn" data-test="notice-dismiss" @click="emit('dismiss')">{{ t('notice.dismiss') }}</button>
      </div>
    </div>

    <div v-if="overridden" class="cf-notice cf-notice--warn" role="status" data-test="notice-overridden">
      <p class="cf-notice__text">{{ t('notice.overridden', { property: overridden.property, actual: overridden.actual }) }}</p>
      <div class="cf-notice__actions">
        <button v-if="codeId(overridden.id)" type="button" class="cf-btn" data-test="notice-open-code" @click="emit('openCode', overridden.id)">
          {{ t('notice.openCode') }}
        </button>
        <button type="button" class="cf-btn" data-test="notice-overridden-dismiss" @click="emit('dismissOverridden')">{{ t('notice.dismiss') }}</button>
      </div>
    </div>

    <div v-if="unusedImport" class="cf-notice" role="status" data-test="notice-unused-import">
      <p class="cf-notice__text">{{ t('notice.unusedImport', { name: unusedImport.name, file: unusedImport.file.split('/').pop() ?? unusedImport.file }) }}</p>
      <div class="cf-notice__actions">
        <button type="button" class="cf-btn cf-btn--primary" data-test="notice-remove-import" @click="emit('removeImport')">{{ t('notice.removeImport') }}</button>
        <button type="button" class="cf-btn" data-test="notice-unused-dismiss" @click="emit('dismissUnusedImport')">{{ t('notice.unusedDismiss') }}</button>
      </div>
    </div>

    <div v-for="n in notices" :key="n.kind" class="cf-notice" role="status" :data-test="`notice-${n.kind}`">
      <p class="cf-notice__text">{{ n.text }}</p>
      <p v-if="n.hint" class="cf-notice__hint">{{ n.hint }}</p>
      <div v-if="n.codeId || (n.kind === 'text' && textProp && sourceText !== null)" class="cf-notice__actions">
        <button
          v-if="n.kind === 'text' && textProp && sourceText !== null"
          type="button"
          class="cf-btn cf-btn--primary"
          data-test="notice-edit-source"
          @click="editSource"
        >
          {{ t('notice.editSource') }}
        </button>
        <button v-if="n.codeId" type="button" class="cf-btn" data-test="notice-open-code" @click="emit('openCode', n.codeId)">
          {{ t('notice.openCode') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cf-notices,
.cf-notices__live {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cf-notices--filled {
  padding: 8px 12px;
  border-top: 1px solid var(--cf-border);
}

.cf-notice {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--cf-border);
  border-left: 3px solid var(--cf-muted);
  border-radius: var(--cf-radius);
}

.cf-notice--warn {
  border-left-color: var(--vscode-editorWarning-foreground, var(--cf-accent));
}

.cf-notice--error {
  border-left-color: var(--vscode-errorForeground, var(--cf-fg));
}

.cf-notice__text,
.cf-notice__hint {
  margin: 0;
}

.cf-notice__hint {
  color: var(--cf-muted);
}

.cf-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
