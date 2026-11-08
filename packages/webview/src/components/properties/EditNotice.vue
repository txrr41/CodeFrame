<script setup lang="ts">
import { computed } from 'vue';
import type { EditOp, InspectData, NodeInfo, NodeRef, SourceEntry } from '@codeframe/core';
import { t } from '../../i18n';
import { primaryId } from '../../ids';
import type { EditFailureInfo } from '../../selection-inspect';

const props = defineProps<{
  node: NodeRef;
  entries: Record<string, SourceEntry>;
  /** `describe` reply for the node's primary id. */
  info: NodeInfo | null;
  components: InspectData['components'];
  failure: EditFailureInfo | null;
  /** Ops waiting for the v-for warning. */
  pending: EditOp[];
}>();
const emit = defineEmits<{
  confirmFor: [];
  cancelFor: [];
  dismiss: [];
  edit: [op: EditOp];
  openCode: [id: string];
}>();

type Notice = { kind: string; text: string; hint?: string; codeId?: string };

const mainId = computed(() => primaryId(props.node));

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

/** `title`, `props.title` or `$props.title` naming a prop of the component this node is the root of. */
const textProp = computed(() => {
  const expr = textExpression.value?.trim();
  const component = props.components[0];
  if (!expr || !component || !props.node.useIds.length) return null;
  const name = expr.replace(/^\$?props\./, '');
  return component.props.some((p) => p.name === name) ? name : null;
});

/** Text typed in the canvas that could not be written in place: "Edit at the source" sends it to the prop. */
const sourceText = computed(() => (textFailure.value?.op.kind === 'setText' ? textFailure.value.op.text : null));

const pascal = (tag: string) => tag.replace(/(^|-)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase());

/** A component use whose own template is not in the map: it comes from a library. */
const library = computed(() => {
  if (props.node.ownId) return null;
  const use = props.node.useIds[0] ? props.entries[props.node.useIds[0]] : undefined;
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

/** A failed edit, unless the text notice above already explains it. */
const failureNotice = computed<Notice | null>(() => {
  const f = props.failure;
  if (!f || f === textFailure.value) return null;
  const file = props.entries[f.op.id]?.file ?? '';
  switch (f.reason) {
    case 'dirty':
      return { kind: 'failure', text: t('fail.dirty', { file }) };
    case 'stale':
    case 'notFound':
      return { kind: 'failure', text: t(`fail.${f.reason}`) };
    case 'dynamic':
      return { kind: 'failure', text: f.detail ? t('notice.textExpr', { expression: f.detail }) : t('fail.dynamic'), codeId: f.op.id };
    default:
      return { kind: 'failure', text: t(`fail.${f.reason}`), codeId: f.op.id };
  }
});

function editSource() {
  const id = props.node.useIds[0];
  if (id && textProp.value && sourceText.value !== null) emit('edit', { kind: 'setProp', id, name: textProp.value, value: sourceText.value });
}
</script>

<template>
  <div v-if="pending.length || notices.length || failureNotice" class="cf-notices" data-test="notices">
    <div v-if="pending.length" class="cf-notice cf-notice--warn" role="alert" data-test="notice-for">
      <p class="cf-notice__text">{{ t('notice.for') }}</p>
      <div class="cf-notice__actions">
        <button type="button" class="cf-btn cf-btn--primary" data-test="notice-for-confirm" @click="emit('confirmFor')">{{ t('notice.forConfirm') }}</button>
        <button type="button" class="cf-btn" data-test="notice-for-cancel" @click="emit('cancelFor')">{{ t('notice.cancel') }}</button>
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
.cf-notices {
  display: flex;
  flex-direction: column;
  gap: 6px;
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
