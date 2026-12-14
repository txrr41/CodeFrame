import { createBridge } from './bridge.js';
import { createDragger } from './drag.js';
import { dropSlotAt } from './drop.js';
import { createKeyForwarder } from './keys.js';
import { createPicker, type Picker } from './picker.js';
import { createTextEditor, type TextEditor } from './text-edit.js';
import { buildTree } from './tree.js';
import { inspect } from './inspect.js';
import { forceState } from './force-state.js';
import { isRelevantMutation } from './ids.js';
import { createInspectWatcher } from './inspect-watch.js';
import { createPreview } from './preview.js';
import type { DropSlot } from '@codeframe/core';

export { createBridge, type Bridge, type BridgeHandlers } from './bridge.js';
export { keyOf, readIds } from './ids.js';
export { createDragger } from './drag.js';
export { dropSlotAt } from './drop.js';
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
  let dragger: ReturnType<typeof createDragger> | undefined;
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
  /** Key whose pseudo state is forced, or null. */
  let forcedKey: string | null = null;
  const releaseForced = () => {
    forcedKey = null;
    forceState(win.document, null, null);
  };
  const inspectWatcher = createInspectWatcher(win.document, (key, el) => {
    if (bridge.getMode() !== 'edit') return;
    // A re-render may have replaced the element: inspect the one that has the key now, if any.
    const current = picker?.elementByKey(key) ?? null;
    if (!current?.isConnected) return;
    sendInspected(key, current);
    if (current !== el) inspectWatcher.watch(key, current);
  });

  const preview = createPreview(
    win.document,
    (key) => picker?.elementByKey(key) ?? null,
    () => picker?.scheduleRects(),
  );
  /** The last slot a drop probe answered: repeated while the pointer is over the preview. */
  let lastProbeSlot: DropSlot | null = null;
  const onPageHide = () => preview.dispose();
  win.addEventListener('pagehide', onPageHide);

  const bridge = createBridge(win, opts.token, {
    onReady: sendTree,
    onSelectByKey: (key) => picker?.selectByKey(key),
    onClearHover: () => picker?.clearHover(),
    onModeChange: (mode) => {
      dragger?.cancel();
      preview.end(false);
      lastProbeSlot = null;
      if (mode === 'navigate') {
        textEditor?.cancel();
        picker?.clearHover();
        inspectWatcher.stop();
        releaseForced();
      }
    },
    onInspect: (key) => {
      const el = picker?.elementByKey(key);
      if (!el) return inspectWatcher.stop();
      sendInspected(key, el);
      inspectWatcher.watch(key, el);
    },
    onTextRevert: (key) => textEditor?.revert(key),
    onDropProbe: (probe, x, y, dragKey) => {
      // Over the preview, the answer stays the one it is shown at; an answer for another slot (an older drag, a layers row) is not reused.
      const shown = preview.slot();
      const same = !!lastProbeSlot && !!shown && lastProbeSlot.refKey === shown.refKey && lastProbeSlot.position === shown.position;
      if (!(same && preview.holds(x, y))) {
        const dragged = dragKey === null ? null : (picker?.elementByKey(dragKey) ?? null);
        lastProbeSlot = dropSlotAt(win.document, x, y, dragged, (el) => picker?.keyOf(el) ?? null);
      }
      bridge.send({ type: 'cf:dropSlot', probe, slot: lastProbeSlot });
    },
    onPreview: (source, slot) => preview.show(source, slot),
    onPreviewEnd: (keep) => {
      preview.end(keep);
      lastProbeSlot = null;
    },
    onForceState: (key, state) => {
      const el = key === null ? null : (picker?.elementByKey(key) ?? null);
      forcedKey = el && state ? key : null;
      forceState(win.document, el, state);
    },
  });
  textEditor = createTextEditor(win, bridge, (el) => picker?.keyOf(el) ?? null);
  picker = createPicker(
    win,
    bridge,
    (key) => {
      // A new selection releases the forced state and stops re-inspecting the old element. The host
      // echoes every selection back with cf:selectByKey: the same key again changes nothing.
      selectedKey = key;
      if (key !== forcedKey) releaseForced();
      if (key !== inspectWatcher.key()) inspectWatcher.stop();
    },
    (t) => textEditor!.isEditing(t),
  );
  let selectedKey: string | null = null;
  dragger = createDragger(win, bridge, {
    selected: () => (selectedKey ? (picker?.elementByKey(selectedKey) ?? null) : null),
    keyOf: (el) => picker?.keyOf(el) ?? null,
    isEditing: (t) => textEditor!.isEditing(t),
    holds: (x, y) => preview.holds(x, y),
  });
  const stopKeys = createKeyForwarder(win, bridge);

  // `attributeFilter` cannot match the `data-cf-u-*` prefix, so attribute records are filtered here.
  const treeObserver = new MutationObserver((records) => {
    if (!records.some(isRelevantMutation)) return;
    // The page changed (after a drop, the edit's result): a preview kept through the drop goes now.
    preview.appChanged();
    scheduleTree();
  });
  treeObserver.observe(win.document.documentElement, { childList: true, subtree: true, attributes: true });

  return () => {
    clearTimeout(treeTimer);
    treeObserver.disconnect();
    inspectWatcher.stop();
    stopKeys();
    dragger?.dispose();
    preview.dispose();
    win.removeEventListener('pagehide', onPageHide);
    textEditor?.dispose();
    picker?.dispose();
    bridge.dispose();
    win[STARTED] = false;
  };
}
