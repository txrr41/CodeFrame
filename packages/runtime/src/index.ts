import { createBridge } from './bridge.js';
import { createKeyForwarder } from './keys.js';
import { createPicker, type Picker } from './picker.js';
import { createTextEditor, type TextEditor } from './text-edit.js';
import { buildTree } from './tree.js';
import { inspect } from './inspect.js';
import { forceState } from './force-state.js';
import { isRelevantMutation } from './ids.js';
import { createInspectWatcher } from './inspect-watch.js';

export { createBridge, type Bridge, type BridgeHandlers } from './bridge.js';
export { keyOf, readIds } from './ids.js';
export { createKeyForwarder } from './keys.js';
export { createPicker, type Picker } from './picker.js';
export { createTextEditor, type TextEditor } from './text-edit.js';
export { buildTree } from './tree.js';
export { inspect } from './inspect.js';
export { forceState } from './force-state.js';
export type { Mode } from '@codeframe/core';

const STARTED = Symbol.for('codeframe.runtime.started');
const TREE_DEBOUNCE_MS = 150;
const TREE_MAX_WAIT_MS = 500;

/**
 * Starts the in-app runtime. Does nothing on the server (SSR), outside an iframe, or twice.
 * Returns a function that stops everything (listeners, observers, timers) and allows starting again.
 * `version` is the runtime/plugin version injected by the Vite plugin; reserved for the handshake.
 */
export function startRuntime(opts: { token: string; version: string }): () => void {
  const noop = () => {};
  if (typeof window === 'undefined') return noop;
  const win = window as Window & { [STARTED]?: boolean };
  if (win.parent === win || win[STARTED]) return noop;
  win[STARTED] = true;

  let picker: Picker | undefined;
  let textEditor: TextEditor | undefined;
  let treeTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingSince: number | undefined;

  const sendTree = () => {
    treeTimer = undefined;
    pendingSince = undefined;
    bridge.send({ type: 'cf:tree', tree: buildTree(win.document.documentElement) });
    picker?.scheduleRects();
  };
  const scheduleTree = () => {
    if (!bridge.isReady()) return;
    // Trailing debounce, but never wait longer than the max wait while mutations keep coming.
    const now = Date.now();
    pendingSince ??= now;
    clearTimeout(treeTimer);
    treeTimer = setTimeout(sendTree, Math.min(TREE_DEBOUNCE_MS, Math.max(0, pendingSince + TREE_MAX_WAIT_MS - now)));
  };

  const sendInspected = (key: string, el: Element) => bridge.send({ type: 'cf:inspected', key, data: inspect(el) });
  const inspectWatcher = createInspectWatcher(win.document, (key, el) => {
    if (bridge.getMode() === 'edit') sendInspected(key, el);
  });

  const bridge = createBridge(win, opts.token, {
    onReady: sendTree,
    onSelectByKey: (key) => picker?.selectByKey(key),
    onClearHover: () => picker?.clearHover(),
    onModeChange: (mode) => {
      if (mode === 'navigate') {
        textEditor?.cancel();
        picker?.clearHover();
        inspectWatcher.stop();
        forceState(win.document, null, null);
      }
    },
    onInspect: (key) => {
      const el = picker?.elementByKey(key);
      if (!el) return inspectWatcher.stop();
      sendInspected(key, el);
      inspectWatcher.watch(key, el);
    },
    onForceState: (key, state) => {
      const el = key === null ? null : (picker?.elementByKey(key) ?? null);
      forceState(win.document, el, state);
    },
  });
  textEditor = createTextEditor(win, bridge, (el) => picker?.keyOf(el) ?? null);
  picker = createPicker(
    win,
    bridge,
    () => {
      // A new selection: release the forced state and stop re-inspecting the old element.
      forceState(win.document, null, null);
      inspectWatcher.stop();
    },
    (t) => textEditor!.isEditing(t),
  );
  const stopKeys = createKeyForwarder(win, bridge);

  // `attributeFilter` cannot match the `data-cf-u-*` prefix, so attribute records are filtered here.
  const treeObserver = new MutationObserver((records) => {
    if (records.some(isRelevantMutation)) scheduleTree();
  });
  treeObserver.observe(win.document.documentElement, { childList: true, subtree: true, attributes: true });

  return () => {
    clearTimeout(treeTimer);
    treeObserver.disconnect();
    inspectWatcher.stop();
    stopKeys();
    textEditor?.dispose();
    picker?.dispose();
    bridge.dispose();
    win[STARTED] = false;
  };
}
