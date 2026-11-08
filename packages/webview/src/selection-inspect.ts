import { getCurrentScope, onScopeDispose, ref, watch, type Ref } from 'vue';
import type { EditOp, HostToRuntime, InspectData, NodeInfo, NodeRef, PseudoState } from '@codeframe/core';
import { useBridge } from './bridge';
import type { useEdit } from './edit';
import { primaryId } from './ids';

type Canvas = { post(msg: HostToRuntime): void };

/**
 * What the properties panel knows about the selected node, and the wiring that keeps it fresh:
 * - a new selection (in edit mode) sends `cf:inspect` to the runtime and `describe` to the extension;
 * - after an edit, an undo/redo (when its `history` arrives), a `cf:tree` or a runtime reload it inspects again;
 * - the forced pseudo state belongs to one element: released on a new selection or outside edit mode,
 *   applied again after the app reloads.
 */
export function useSelectionInspect(opts: {
  selected: Ref<NodeRef | null>;
  editing: Ref<boolean>;
  canvas: Ref<Canvas | null>;
  edit: ReturnType<typeof useEdit>;
}) {
  const { selected, editing, canvas, edit } = opts;
  const bridge = useBridge();

  /** Last `cf:inspected` for the selected node. */
  const inspected = ref<InspectData | null>(null);
  /** `describe` reply for the selected node (Task 10 builds its notices on it). */
  const nodeInfo = ref<NodeInfo | null>(null);
  /** Pseudo state forced on the selected node; style ops carry it. */
  const pseudoState = ref<PseudoState | null>(null);
  /** An undo/redo was sent: the next `history` means the files changed. */
  let awaitingHistory = false;

  const post = (msg: HostToRuntime) => canvas.value?.post(msg);

  /** Asks the runtime for the computed styles of the selected node (edit mode only). */
  function inspect(): void {
    const key = selected.value?.key;
    if (editing.value && key) post({ type: 'cf:inspect', key });
  }

  function onInspected(key: string, data: InspectData): void {
    if (key === selected.value?.key) inspected.value = data;
  }

  watch(
    () => [selected.value?.key, editing.value] as const,
    ([key, isEditing], [prevKey]) => {
      if (key !== prevKey) {
        inspected.value = null;
        nodeInfo.value = null;
      }
      if ((key !== prevKey || !isEditing) && pseudoState.value) {
        pseudoState.value = null;
        post({ type: 'cf:forceState', key: null, state: null });
      }
      if (!key || !isEditing) return;
      inspect();
      const id = primaryId(selected.value);
      if (id) bridge.post({ type: 'describe', id });
    },
  );

  function setState(state: PseudoState | null): void {
    pseudoState.value = state;
    post({ type: 'cf:forceState', key: selected.value?.key ?? null, state });
    // Forced styles change the computed values the panel shows.
    inspect();
  }

  /** A reloaded runtime lost the forced state (the selection was already sent again by the canvas). */
  function onReady(): void {
    if (pseudoState.value && selected.value) post({ type: 'cf:forceState', key: selected.value.key, state: pseudoState.value });
    inspect();
  }

  async function send(op: EditOp): Promise<void> {
    await edit.send(op);
    // Even after a failure: the fields drop what was typed and show the real values again.
    inspect();
  }

  function undo(): void {
    if (!edit.history.value.canUndo) return;
    awaitingHistory = true;
    edit.undo();
  }

  function redo(): void {
    if (!edit.history.value.canRedo) return;
    awaitingHistory = true;
    edit.redo();
  }

  watch(edit.history, () => {
    if (!awaitingHistory) return;
    awaitingHistory = false;
    inspect();
  });

  const stopNodeInfo = bridge.on('nodeInfo', (m) => {
    if (m.id === primaryId(selected.value)) nodeInfo.value = m.info;
  });
  if (getCurrentScope()) onScopeDispose(stopNodeInfo);

  return { inspected, nodeInfo, pseudoState, inspect, onInspected, onReady, setState, send, undo, redo };
}
