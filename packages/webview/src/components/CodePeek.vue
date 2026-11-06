<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { t } from '../i18n';

const props = defineProps<{ file: string; line: number; startLine: number; text: string }>();
const emit = defineEmits<{ openInEditor: []; copyPath: []; close: [] }>();

const dialog = ref<HTMLElement | null>(null);
const openButton = ref<HTMLButtonElement | null>(null);
let returnFocus: HTMLElement | null = null;

const lines = computed(() => props.text.split(/\r?\n/).map((text, i) => ({ n: props.startLine + i, text })));

onMounted(() => {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  openButton.value?.focus();
});

onBeforeUnmount(() => returnFocus?.focus());

/** Keeps Tab inside the dialog while it is open. */
function trapTab(e: KeyboardEvent) {
  const focusable = dialog.value?.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]');
  if (!focusable?.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}
</script>

<template>
  <div class="cf-peek-backdrop" @click.self="emit('close')">
    <section
      ref="dialog"
      class="cf-peek"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cf-peek-title"
      @keydown.esc.stop="emit('close')"
      @keydown.tab="trapTab"
    >
      <header class="cf-peek__head">
        <h2 id="cf-peek-title" class="cf-peek__title">{{ t('code.title') }}</h2>
        <span class="cf-peek__path cf-mono">{{ t('inspector.fileLine', { file, line }) }}</span>
        <button type="button" data-test="close" class="cf-icon-btn" :aria-label="t('code.close')" @click="emit('close')">
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </header>

      <pre class="cf-peek__code cf-mono" tabindex="0"><code><span
        v-for="l in lines"
        :key="l.n"
        class="cf-peek__line"
        :aria-current="l.n === line ? 'true' : undefined"
      ><span class="cf-peek__num">{{ l.n }}</span><span class="cf-peek__src">{{ l.text }}</span></span></code></pre>

      <footer class="cf-peek__actions">
        <button type="button" data-test="copy" class="cf-btn" @click="emit('copyPath')">
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V5a2 2 0 0 1 2-2h8" />
          </svg>
          {{ t('code.copy') }}
        </button>
        <button ref="openButton" type="button" data-test="open" class="cf-btn cf-btn--primary" @click="emit('openInEditor')">
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6" />
            <path d="M20 4 11 13" />
            <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
          {{ t('code.open') }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.cf-peek-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.4);
}

.cf-peek {
  display: flex;
  flex-direction: column;
  width: min(760px, 100%);
  max-height: 100%;
  border: 1px solid var(--cf-widget-border);
  border-radius: 6px;
  background: var(--cf-widget);
  box-shadow: 0 8px 32px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.36));
}

.cf-peek__head {
  display: flex;
  align-items: center;
  gap: var(--cf-gap);
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid var(--cf-border);
}

.cf-peek__title {
  margin: 0;
  font-size: var(--cf-font-size);
  font-weight: 600;
}

.cf-peek__path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--cf-muted);
}

.cf-peek__code {
  margin: 0;
  padding: 8px 0;
  overflow: auto;
  background: var(--cf-code-bg);
  font-size: var(--vscode-editor-font-size, 12px);
  line-height: 1.6;
}

.cf-peek__line {
  display: block;
  padding: 0 12px;
}

.cf-peek__line[aria-current='true'] {
  background: var(--cf-line-highlight);
  box-shadow: inset 2px 0 0 var(--cf-accent);
}

.cf-peek__num {
  display: inline-block;
  min-width: 4ch;
  margin-right: 16px;
  text-align: right;
  color: var(--cf-muted);
  user-select: none;
}

.cf-peek__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--cf-gap);
  padding: 8px 12px;
  border-top: 1px solid var(--cf-border);
}
</style>
