<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Mode, NodeRef, RuntimeInfo, SourceEntry, StatusItem, TreeNode } from '@codeframe/core';
import { useBridge } from './bridge';
import { useEdit } from './edit';
import { primaryId } from './ids';
import { setLocale, t } from './i18n';
import { useSelectionInspect } from './selection-inspect';
import CanvasView from './components/CanvasView.vue';
import CodePeek from './components/CodePeek.vue';
import InspectorPanel from './components/InspectorPanel.vue';
import LayersPanel from './components/LayersPanel.vue';
import PropertiesPanel from './components/properties/PropertiesPanel.vue';
import StatusBar from './components/StatusBar.vue';
import SystemStopped from './components/SystemStopped.vue';
import TopBar from './components/TopBar.vue';

type Snippet = { id: string; file: string; line: number; startLine: number; text: string };

const bridge = useBridge();
const edit = useEdit();

const items = ref<StatusItem[]>([]);
const runtime = ref<RuntimeInfo | null>(null);
const entries = ref<Record<string, SourceEntry>>({});
const tree = ref<TreeNode[]>([]);
const mode = ref<Mode>('navigate');
const selected = ref<NodeRef | null>(null);
const pendingSnippet = ref<string | null>(null);
const snippet = ref<Snippet | null>(null);
/** Id whose snippet the extension could not produce; shown inline in the inspector. */
const snippetError = ref<string | null>(null);
const inspector = ref<InstanceType<typeof InspectorPanel> | null>(null);
const canvas = ref<InstanceType<typeof CanvasView> | null>(null);

const editing = computed(() => mode.value === 'edit');
const selection = useSelectionInspect({ selected, editing, canvas, edit, entries });
const { inspected, nodeInfo, infos, overridden, pseudoState, ask, failure } = selection;
/** Id picked in the scope bar for the selected node; null is the default target. */
const scopeChoice = ref<string | null>(null);

/** system/vite (or the Laravel app) in error means there is nothing to show in the canvas. */
const blocking = computed(
  () =>
    items.value.find((i) => (i.id === 'system' || i.id === 'vite') && i.level === 'error') ??
    items.value.find((i) => i.id === 'app' && i.level === 'error') ??
    null,
);

/** Parent key of every node, for Esc. */
const parents = computed(() => {
  const map = new Map<string, string | null>();
  const walk = (nodes: TreeNode[], parent: string | null) => {
    for (const n of nodes) {
      map.set(n.key, parent);
      walk(n.children, n.key);
    }
  };
  walk(tree.value, null);
  return map;
});

function findNode(key: string, nodes: TreeNode[] = tree.value): TreeNode | null {
  for (const n of nodes) {
    if (n.key === key) return n;
    const hit = findNode(key, n.children);
    if (hit) return hit;
  }
  return null;
}

function toRef(n: TreeNode): NodeRef {
  return n.ownId === undefined ? { key: n.key, useIds: n.useIds } : { key: n.key, ownId: n.ownId, useIds: n.useIds };
}

const selectedLabel = computed(() => {
  const id = primaryId(selected.value);
  return (id && entries.value[id]?.tag) || '';
});

/** Selecting only selects. Code is requested only by "View code" (never here). */
function selectKey(key: string | null) {
  const node = key ? findNode(key) : null;
  selected.value = node ? toRef(node) : null;
}

/** Picking a layer is an edit action: in navigate mode it switches to edit first. */
function onLayerSelect(key: string) {
  mode.value = 'edit';
  selectKey(key);
}

async function closePeek() {
  snippet.value = null;
  await nextTick();
  inspector.value?.focusViewCode();
}

function onRuntimeSelect(node: NodeRef | null) {
  selected.value = node;
}

function onTree(next: TreeNode[]) {
  tree.value = next;
  bridge.post({ type: 'treeChanged' });
  // Keep the selection if its key still exists.
  if (selected.value && !findNode(selected.value.key)) selected.value = null;
  // The page changed (HMR after an edit, undo, navigation): the values shown may be stale.
  else selection.inspect();
}

// A snippet reply that never comes must not leave the button busy after the selection changes.
watch(
  () => selected.value?.key,
  () => {
    pendingSnippet.value = null;
    snippetError.value = null;
    scopeChoice.value = null;
  },
);

function viewCode(id: string) {
  pendingSnippet.value = id;
  snippetError.value = null;
  bridge.post({ type: 'requestSnippet', id });
}

function openInEditor() {
  const s = snippet.value;
  if (!s) return;
  bridge.post({ type: 'openInEditor', file: s.file, line: s.line, column: entries.value[s.id]?.column ?? 1 });
}

function copyPath() {
  const s = snippet.value;
  if (s) bridge.post({ type: 'copyPath', file: s.file, line: s.line });
}

/** "Open in code" from a notice: the element's place in its file. */
function openCode(id: string) {
  const e = entries.value[id];
  if (e) bridge.post({ type: 'openInEditor', file: e.file, line: e.line, column: e.column });
}

/** `a` is `b` or one of its ancestors in the tree. */
function isAncestorOrSelf(a: string, b: string): boolean {
  for (let k: string | null | undefined = b; k; k = parents.value.get(k)) if (k === a) return true;
  return false;
}

/**
 * Text typed in the canvas: only in edit mode and for the selected node (or one on its chain); anything
 * else is put back in the app. Where it is written is decided by `commitText`.
 */
function onTextCommit(key: string, text: string) {
  const sel = selected.value;
  const node = findNode(key);
  if (!editing.value || !sel || !node || !(isAncestorOrSelf(key, sel.key) || isAncestorOrSelf(sel.key, key))) {
    selection.revertText(key);
    return;
  }
  selection.commitText(toRef(node), key, text, scopeChoice.value);
}

function onStatusAction(action: NonNullable<StatusItem['action']>) {
  bridge.post({ type: action });
}

/** Inputs that do not take text (checkbox, color, range…) keep the shortcuts working. */
const NOT_TEXT = new Set(['checkbox', 'radio', 'color', 'range', 'button', 'submit', 'reset', 'file', 'image']);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return target instanceof HTMLInputElement && !NOT_TEXT.has(target.type);
}

/** E toggles the mode; Esc (edit mode) selects the parent; undo/redo go to the extension. True when the key was handled. */
function shortcut(key: 'e' | 'Escape' | 'undo' | 'redo'): boolean {
  // Undo and redo work even while the code preview is open; E and Esc belong to the preview then.
  if (key === 'undo' || key === 'redo') {
    if (key === 'undo') selection.undo();
    else selection.redo();
    return true;
  }
  if (snippet.value) return false;
  if (key === 'e') {
    mode.value = editing.value ? 'navigate' : 'edit';
    return true;
  }
  if (editing.value && selected.value) {
    selectKey(parents.value.get(selected.value.key) ?? null);
    return true;
  }
  return false;
}

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || isTyping(e.target)) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
    if (shortcut(e.shiftKey ? 'redo' : 'undo')) e.preventDefault();
    return;
  }
  const isE = (e.key === 'e' || e.key === 'E') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;
  if ((isE && shortcut('e')) || (e.key === 'Escape' && shortcut('Escape'))) e.preventDefault();
}

const off: (() => void)[] = [];
onMounted(() => {
  off.push(
    bridge.on('setLocale', (m) => setLocale(m.locale)),
    bridge.on('state', (m) => {
      items.value = m.items;
      runtime.value = m.runtime;
    }),
    bridge.on('map', (m) => {
      entries.value = Object.fromEntries(m.entries.map((e) => [e.id, e]));
    }),
    bridge.on('snippet', (m) => {
      if (m.id !== pendingSnippet.value) return;
      pendingSnippet.value = null;
      snippet.value = { id: m.id, file: m.file, line: m.line, startLine: m.startLine, text: m.text };
    }),
    bridge.on('snippetError', (m) => {
      if (m.id !== pendingSnippet.value) return;
      pendingSnippet.value = null;
      snippetError.value = m.id;
    }),
  );
  window.addEventListener('keydown', onKeydown);
  bridge.post({ type: 'ready' });
});

onBeforeUnmount(() => {
  off.forEach((stop) => stop());
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div class="cf-app" :class="{ 'cf-app--editing': editing }">
    <TopBar
      v-model:mode="mode"
      class="cf-app__top"
      :page="runtime?.appUrl ?? null"
      :history="edit.history.value"
      @undo="selection.undo()"
      @redo="selection.redo()"
    />

    <LayersPanel class="cf-app__left" :tree="tree" :entries="entries" :selected-key="selected?.key ?? null"
      :show-selection="editing"
      @select="onLayerSelect"
    />

    <main class="cf-app__canvas" :aria-label="t('canvas.label')">
      <SystemStopped v-if="blocking" :item="blocking" @run-dev="onStatusAction('runDev')" />
      <CanvasView
        v-else-if="runtime"
        ref="canvas"
        :app-url="runtime.appUrl"
        :token="runtime.token"
        :mode="mode"
        :selected-key="selected?.key ?? null"
        :label="selectedLabel"
        @tree="onTree"
        @select="onRuntimeSelect"
        @key="shortcut"
        @inspected="selection.onInspected"
        @text-commit="onTextCommit"
        @ready="selection.onReady"
      />
      <p v-else class="cf-app__waiting">{{ t('canvas.waiting') }}</p>
    </main>

    <PropertiesPanel
      v-if="editing"
      class="cf-app__right"
      :node="selected"
      :entries="entries"
      :data="inspected"
      v-model:chosen-id="scopeChoice"
      :info="nodeInfo"
      :infos="infos"
      :overridden="overridden"
      :failure="failure"
      :ask="ask"
      :state="pseudoState"
      @update:state="selection.setState"
      @edit="selection.send"
      @confirm-pending="selection.confirmPending"
      @cancel-pending="selection.cancelPending"
      @dismiss-failure="selection.dismissFailure"
      @dismiss-overridden="selection.dismissOverridden"
      @open-code="openCode"
    >
      <template #header>
        <InspectorPanel
          ref="inspector"
          :node="selected"
          :entries="entries"
          :loading="pendingSnippet !== null"
          :error="snippetError !== null"
          @view-code="viewCode"
        />
      </template>
    </PropertiesPanel>

    <StatusBar class="cf-app__status" :items="items" @action="onStatusAction" />

    <CodePeek
      v-if="snippet"
      :file="snippet.file"
      :line="snippet.line"
      :start-line="snippet.startLine"
      :text="snippet.text"
      @open-in-editor="openInEditor"
      @copy-path="copyPath"
      @close="closePeek"
    />
  </div>
</template>

<style scoped>
.cf-app {
  display: grid;
  grid-template-columns: var(--cf-side-w) minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'top top'
    'left canvas'
    'status status';
  height: 100%;
}

.cf-app--editing {
  grid-template-columns: var(--cf-side-w) minmax(0, 1fr) var(--cf-side-w);
  grid-template-areas:
    'top top top'
    'left canvas right'
    'status status status';
}

.cf-app__top {
  grid-area: top;
}

.cf-app__left {
  grid-area: left;
}

.cf-app__canvas {
  grid-area: canvas;
  min-width: 0;
  min-height: 0;
}

.cf-app__right {
  grid-area: right;
}

.cf-app__status {
  grid-area: status;
}

.cf-app__waiting {
  margin: 0;
  padding: 24px;
  color: var(--cf-muted);
  text-align: center;
}
</style>
