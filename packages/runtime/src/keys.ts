import type { Bridge } from './bridge.js';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return true;
  if ((target as HTMLElement).isContentEditable) return true;
  // jsdom and some hosts do not implement isContentEditable.
  return target.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * While the focus is inside the app iframe, the webview never sees the keyboard: forwards the
 * Codeframe shortcuts to the host as `cf:key`. Esc only in edit mode, E in both modes; never while
 * typing, on key repeat or with modifiers. The default is prevented only in edit mode, so the app
 * keeps its own keys while navigating. Returns a function that stops listening.
 */
export function createKeyForwarder(win: Window, bridge: Bridge): () => void {
  const onKeydown = (e: KeyboardEvent) => {
    if (!bridge.isReady() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    const editing = bridge.getMode() === 'edit';
    let key: 'Escape' | 'e';
    if (e.key === 'e' || e.key === 'E') key = 'e';
    else if (e.key === 'Escape' && editing) key = 'Escape';
    else return;
    if (editing) e.preventDefault();
    bridge.send({ type: 'cf:key', key });
  };
  win.document.addEventListener('keydown', onKeydown, true);
  return () => win.document.removeEventListener('keydown', onKeydown, true);
}
