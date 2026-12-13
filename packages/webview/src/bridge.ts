import type { ExtToWebview, WebviewToExt } from '@codeframe/core';

type VsCodeApi = { postMessage(msg: unknown): void; getState(): unknown; setState(state: unknown): void };

declare global {
  function acquireVsCodeApi(): VsCodeApi;
}

type Handler<T extends ExtToWebview['type']> = (msg: Extract<ExtToWebview, { type: T }>) => void;

const EXT_TYPES = new Set<string>(['state', 'map', 'setLocale', 'snippet', 'snippetError', 'editResult', 'nodeInfo', 'history', 'palette'] satisfies ExtToWebview['type'][]);

let api: VsCodeApi | undefined;

/** `acquireVsCodeApi()` may be called only once per webview, so the instance is shared. */
function vscode(): VsCodeApi {
  return (api ??= acquireVsCodeApi());
}

/**
 * VS Code delivers extension messages from its own host frame (not `window.parent`), always with the
 * webview's own origin. The app iframe has the app's origin, so it never passes.
 */
function fromExtension(e: MessageEvent): boolean {
  if (e.origin !== window.location.origin) return false;
  const data = e.data as { type?: unknown } | null;
  return typeof data === 'object' && data !== null && typeof data.type === 'string' && EXT_TYPES.has(data.type);
}

export function useBridge() {
  return {
    post(msg: WebviewToExt): void {
      vscode().postMessage(msg);
    },
    /** Listens for one extension message type. Returns a function that stops listening. */
    on<T extends ExtToWebview['type']>(type: T, handler: Handler<T>): () => void {
      const listener = (e: MessageEvent) => {
        if (fromExtension(e) && (e.data as ExtToWebview).type === type) handler(e.data as Extract<ExtToWebview, { type: T }>);
      };
      window.addEventListener('message', listener);
      return () => window.removeEventListener('message', listener);
    },
  };
}
