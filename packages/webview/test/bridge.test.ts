import './vscode-stub';
import { describe, expect, it, vi } from 'vitest';
import { useBridge } from '../src/bridge';

const state = { type: 'state', items: [], runtime: null };

/** How VS Code really delivers extension messages: from another window, with the webview's own origin. */
function deliver(data: unknown, origin: string): void {
  const other = document.createElement('iframe');
  document.body.appendChild(other);
  window.dispatchEvent(new MessageEvent('message', { data, origin, source: other.contentWindow }));
  other.remove();
}

describe('useBridge', () => {
  it('accepts extension messages that come from another window with the webview origin', () => {
    const handler = vi.fn();
    const stop = useBridge().on('state', handler);
    deliver(state, window.location.origin);
    stop();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('rejects the same message from another origin (the app iframe)', () => {
    const handler = vi.fn();
    const stop = useBridge().on('state', handler);
    deliver(state, 'http://localhost:5173');
    stop();
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects unknown message types even from the webview origin', () => {
    const handler = vi.fn();
    const stop = useBridge().on('state', handler);
    deliver({ type: 'cf:tree', tree: [] }, window.location.origin);
    stop();
    expect(handler).not.toHaveBeenCalled();
  });
});
