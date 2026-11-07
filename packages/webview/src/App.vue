<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { EditOp, InspectData, Mode, NodeInfo, NodeRef, PseudoState, RuntimeInfo, SourceEntry, StatusItem, TreeNode } from '@codeframe/core';
import { useBridge } from './bridge';
import { useEdit } from './edit';
import { primaryId } from './ids';
import { setLocale, t } from './i18n';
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
/** Last `cf:inspected` for the selected node. */
const inspected = ref<InspectData | null>(null);
/** `describe` reply for the selected node (Task 10 builds its notices on it). */
const nodeInfo = ref<NodeInfo | null>(null);
/** Pseudo state forced on the selected node; style ops carry it. */
const pseudoState = ref<PseudoState | null>(null);

const editing = computed(() => mode.value === 'edit');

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
  else inspect();
}

/** Asks the runtime for the computed styles of the selected node (edit mode only). */
function inspect() {
  const key = selected.value?.key;
  if (editing.value && key) canvas.value?.post({ type: 'cf:inspect', key });
}

function onInspected(key: string, data: InspectData) {
  if (key === selected.value?.key) inspected.value = data;
}

// A new selection (or entering edit mode) reads the element again: styles from the runtime, source facts from the extension.
watch(
  () => [selected.value?.key, editing.value] as const,
  ([key, isEditing], [prevKey]) => {
    if (key !== prevKey) {
      inspected.value = null;
      nodeInfo.value = null;
    }
    // A forced state belongs to one element in edit mode: release it when either changes.
    if ((key !== prevKey || !isEditing) && pseudoState.value) {
      pseudoState.value = null;
      canvas.value?.post({ type: 'cf:forceState', key: null, state: null });
    }
    if (!key || !isEditing) return;
    inspect();
    const id = primaryId(selected.value);
    if (id) bridge.post({ type: 'describe', id });
  },
);

function onStateChange(state: PseudoState | null) {
  pseudoState.value = state;
  const key = selected.value?.key ?? null;
  canvas.value?.post({ type: 'cf:forceState', key, state });
  // Forced styles change the computed values the panel shows.
  inspect();
}

async function onEdit(op: EditOp) {
  await edit.send(op);
  // Even after a failure: the fields drop what was typed and show the real values again.
  inspect();
}

// A snippet reply that never comes must not leave the button busy after the selection changes.
watch(
  () => selected.value?.key,
  () => {
    pendingSnippet.value = null;
    snippetError.value = null;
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

function onStatusAction(action: NonNullable<StatusItem['action']>) {
  bridge.post({ type: action });
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/** E toggles the mode; Esc (edit mode) selects the parent. True when the key was handled. */
function shortcut(key: 'e' | 'Escape'): boolean {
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
    e.preventDefault();
    if (e.shiftKey) {
      if (edit.history.value.canRedo) edit.redo();
    } else if (edit.history.value.canUndo) edit.undo();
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
    bridge.on('nodeInfo', (m) => {
      if (m.id === primaryId(selected.value)) nodeInfo.value = m.info;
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
      @undo="edit.undo()"
      @redo="edit.redo()"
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
        @inspected="onInspected"
      />
      <p v-else class="cf-app__waiting">{{ t('canvas.waiting') }}</p>
    </main>

    <PropertiesPanel
      v-if="editing"
      class="cf-app__right"
      :node="selected"
      :entries="entries"
      :data="inspected"
      :state="pseudoState"
      @update:state="onStateChange"
      @edit="onEdit"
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
