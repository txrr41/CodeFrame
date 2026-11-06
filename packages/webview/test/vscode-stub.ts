import { vi } from 'vitest';

/** Messages the webview sent to the extension through the stubbed `acquireVsCodeApi()`. */
export const posted: unknown[] = [];

vi.stubGlobal('acquireVsCodeApi', () => ({
  postMessage: (msg: unknown) => posted.push(msg),
  getState: () => undefined,
  setState: () => undefined,
}));
