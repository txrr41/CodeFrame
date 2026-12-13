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
 * Codeframe shortcuts to the host as `cf:key`. Esc only in edit mode, E in both modes, Ctrl/Cmd+Z
 * (undo) and Ctrl/Cmd+Shift+Z (redo) only in edit mode; never while typing or on key repeat. In edit mode also Delete/Backspace (delete), Ctrl/Cmd+D (duplicate) and Alt+Up/Down (moveUp/moveDown), never with Shift (as in the webview); any other Alt combination is ignored. The default is prevented only in edit mode, so the app
 * keeps its own keys while navigating. Returns a function that stops listening.
 */
export function createKeyForwarder(win: Window, bridge: Bridge): () => void {
  const onKeydown = (e: KeyboardEvent) => {
    if (!bridge.isReady() || e.repeat || isTyping(e.target)) return;
    const editing = bridge.getMode() === 'edit';
    if (e.altKey) {
      // Only Alt+arrows (move up/down among siblings); every other Alt combination is left alone.
      if (!editing || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      bridge.send({ type: 'cf:key', key: e.key === 'ArrowUp' ? 'moveUp' : 'moveDown' });
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      // Codeframe's own undo/redo, only while editing (navigating leaves the app's shortcuts alone).
      if (!editing) return;
      const k = e.key.toLowerCase();
      if (k === 'd' && !e.shiftKey) {
        e.preventDefault();
        bridge.send({ type: 'cf:key', key: 'duplicate' });
      } else if (k === 'z') {
        e.preventDefault();
        bridge.send({ type: 'cf:key', key: e.shiftKey ? 'redo' : 'undo' });
      }
      return;
    }
    if (editing && !e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      bridge.send({ type: 'cf:key', key: 'delete' });
      return;
    }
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
