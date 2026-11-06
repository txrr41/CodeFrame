import { createBridge } from './bridge.js';
import { createPicker, type Picker } from './picker.js';
import { buildTree } from './tree.js';

export { createBridge, type Bridge, type BridgeHandlers } from './bridge.js';
export { keyOf, readIds } from './ids.js';
export { createPicker, type Picker } from './picker.js';
export { buildTree } from './tree.js';
export type { Mode } from '@codeframe/core';

const STARTED = Symbol.for('codeframe.runtime.started');
const TREE_DEBOUNCE_MS = 150;

/**
 * Starts the in-app runtime. Does nothing outside an iframe and does nothing twice.
 * `version` is the runtime/plugin version injected by the Vite plugin; reserved for the handshake.
 */
export function startRuntime(opts: { token: string; version: string }): void {
  const win = window as Window & { [STARTED]?: boolean };
  if (win.parent === win || win[STARTED]) return;
  win[STARTED] = true;

  let picker: Picker | undefined;
  let treeTimer: ReturnType<typeof setTimeout> | undefined;

  const sendTree = () => {
    treeTimer = undefined;
    bridge.send({ type: 'cf:tree', tree: buildTree(win.document.documentElement) });
    picker?.scheduleRects();
  };
  const scheduleTree = () => {
    if (!bridge.isReady()) return;
    clearTimeout(treeTimer);
    treeTimer = setTimeout(sendTree, TREE_DEBOUNCE_MS);
  };

  const bridge = createBridge(win, opts.token, {
    onReady: sendTree,
    onSelectByKey: (key) => picker?.selectByKey(key),
    onClearHover: () => picker?.clearHover(),
    onModeChange: (mode) => {
      if (mode === 'navigate') picker?.clearHover();
    },
  });
  picker = createPicker(win, bridge);

  new MutationObserver(scheduleTree).observe(win.document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
  });
}
