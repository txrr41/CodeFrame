import { vi } from 'vitest';

/** Sets up a fake parent window (a real jsdom window from an iframe) and returns helpers. */
export function setupParent() {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const parent = iframe.contentWindow as Window;
  const parentPost = vi.fn();
  (parent as unknown as { postMessage: unknown }).postMessage = parentPost;
  Object.defineProperty(window, 'parent', { value: parent, configurable: true });
  const post = (data: unknown, origin = 'vscode-webview://abc', source: Window | null = parent) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  const hello = () => post({ type: 'cf:hello', token: 'tok' });
  const restore = () => {
    delete (window as unknown as { parent?: unknown }).parent;
    iframe.remove();
  };
  return { parent, parentPost, post, hello, restore };
}

export function click(el: Element): MouseEvent {
  const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
}

export function submit(el: Element): Event {
  const ev = new Event('submit', { bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
}
