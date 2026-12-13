import type { HostToRuntime, Mode, PseudoState, RuntimeToHost } from '@codeframe/core';

export type BridgeHandlers = {
  onReady?: () => void;
  onSelectByKey?: (key: string | null) => void;
  onClearHover?: () => void;
  onModeChange?: (mode: Mode) => void;
  onInspect?: (key: string) => void;
  onForceState?: (key: string | null, state: PseudoState | null) => void;
  onTextRevert?: (key: string) => void;
  onDropProbe?: (probe: number, x: number, y: number, dragKey: string | null) => void;
};

export type Bridge = {
  getMode(): Mode;
  setMode(m: Mode): void;
  /** True after a valid hello; the picker stays inert until then. */
  isReady(): boolean;
  /** Posts to the origin of the hello event. Does nothing before a valid hello. */
  send(msg: RuntimeToHost): void;
  dispose(): void;
};

function parseHostMessage(data: unknown): HostToRuntime | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case 'cf:hello':
      return typeof m.token === 'string' ? { type: 'cf:hello', token: m.token } : null;
    case 'cf:setMode':
      return m.mode === 'navigate' || m.mode === 'edit' ? { type: 'cf:setMode', mode: m.mode } : null;
    case 'cf:selectByKey':
      return m.key === null || typeof m.key === 'string' ? { type: 'cf:selectByKey', key: m.key } : null;
    case 'cf:clearHover':
      return { type: 'cf:clearHover' };
    case 'cf:inspect':
      return typeof m.key === 'string' ? { type: 'cf:inspect', key: m.key } : null;
    case 'cf:forceState': {
      if (m.key !== null && typeof m.key !== 'string') return null;
      if (m.state === null) return { type: 'cf:forceState', key: m.key, state: null };
      return m.state === 'hover' || m.state === 'focus' || m.state === 'active'
        ? { type: 'cf:forceState', key: m.key, state: m.state }
        : null;
    }
    case 'cf:textRevert':
      return typeof m.key === 'string' ? { type: 'cf:textRevert', key: m.key } : null;
    case 'cf:dropProbe':
      return typeof m.probe === 'number' &&
        Number.isFinite(m.probe) &&
        typeof m.x === 'number' &&
        Number.isFinite(m.x) &&
        typeof m.y === 'number' &&
        Number.isFinite(m.y) &&
        (m.dragKey === null || typeof m.dragKey === 'string')
        ? { type: 'cf:dropProbe', probe: m.probe, x: m.x, y: m.y, dragKey: m.dragKey }
        : null;
    default:
      return null;
  }
}

export function createBridge(win: Window, token: string, handlers: BridgeHandlers = {}): Bridge {
  let mode: Mode = 'navigate';
  let hostOrigin: string | null = null;

  const setMode = (m: Mode) => {
    if (m === mode) return;
    mode = m;
    handlers.onModeChange?.(m);
  };

  const send = (msg: RuntimeToHost) => {
    if (hostOrigin === null) return;
    win.parent.postMessage(msg, hostOrigin);
  };

  const onMessage = (event: MessageEvent) => {
    if (event.source !== win.parent) return;
    const msg = parseHostMessage(event.data);
    if (!msg) return;

    if (msg.type === 'cf:hello') {
      if (msg.token !== token) return;
      // postMessage(msg, "null") throws, and a second origin must not take over the channel.
      if (!event.origin || event.origin === 'null') return;
      if (hostOrigin !== null && event.origin !== hostOrigin) return;
      hostOrigin = event.origin;
      send({ type: 'cf:ready', token });
      handlers.onReady?.();
      return;
    }

    // Everything else needs a prior valid hello, from the same origin.
    if (hostOrigin === null || event.origin !== hostOrigin) return;
    switch (msg.type) {
      case 'cf:setMode':
        setMode(msg.mode);
        break;
      case 'cf:selectByKey':
        handlers.onSelectByKey?.(msg.key);
        break;
      case 'cf:clearHover':
        handlers.onClearHover?.();
        break;
      case 'cf:inspect':
        handlers.onInspect?.(msg.key);
        break;
      case 'cf:forceState':
        // Only meaningful while editing; navigating must not leave the app in a forced state.
        if (mode === 'edit') handlers.onForceState?.(msg.key, msg.state);
        break;
      case 'cf:textRevert':
        handlers.onTextRevert?.(msg.key);
        break;
      case 'cf:dropProbe':
        if (mode === 'edit') handlers.onDropProbe?.(msg.probe, msg.x, msg.y, msg.dragKey);
        break;
    }
  };

  win.addEventListener('message', onMessage);

  return {
    getMode: () => mode,
    setMode,
    isReady: () => hostOrigin !== null,
    send,
    dispose: () => win.removeEventListener('message', onMessage),
  };
}
