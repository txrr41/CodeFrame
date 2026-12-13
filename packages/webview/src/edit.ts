import { getCurrentScope, onScopeDispose, readonly, ref, type Ref } from 'vue';
import type { EditFailure, EditOp, HistoryState } from '@codeframe/core';
import { useBridge } from './bridge';

export type EditResult = { ok: boolean; reason?: EditFailure; detail?: string | null; selectId?: string; unusedImport?: string };

const EMPTY_HISTORY: HistoryState = { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null };

/**
 * Sends edit operations to the extension and pairs each `editResult` with its request by `requestId`.
 * The extension always answers an `edit` with `editResult` and then `history`.
 */
export function useEdit() {
  const bridge = useBridge();
  const history = ref<HistoryState>(EMPTY_HISTORY);
  const pending = new Map<number, (r: EditResult) => void>();
  let nextId = 1;

  const off = [
    bridge.on('editResult', (m) => {
      const resolve = pending.get(m.requestId);
      if (!resolve) return;
      pending.delete(m.requestId);
      resolve(
        m.ok
          ? { ok: true, ...(m.selectId !== undefined && { selectId: m.selectId }), ...(m.unusedImport !== undefined && { unusedImport: m.unusedImport }) }
          : { ok: false, reason: m.reason, detail: m.detail },
      );
    }),
    bridge.on('history', (m) => {
      history.value = m.state;
    }),
  ];

  function dispose(): void {
    off.forEach((stop) => stop());
    // Nobody will answer these any more: settle them so callers do not wait forever.
    for (const resolve of pending.values()) resolve({ ok: false, reason: 'writeFailed', detail: null });
    pending.clear();
  }
  if (getCurrentScope()) onScopeDispose(dispose);

  return {
    send(op: EditOp): Promise<EditResult> {
      const requestId = nextId++;
      return new Promise<EditResult>((resolve) => {
        pending.set(requestId, resolve);
        bridge.post({ type: 'edit', requestId, op });
      });
    },
    history: readonly(history) as Readonly<Ref<HistoryState>>,
    undo(): void {
      bridge.post({ type: 'undo' });
    },
    redo(): void {
      bridge.post({ type: 'redo' });
    },
    dispose,
  };
}
