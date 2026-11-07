import type { Bridge } from './bridge.js';

export type TextEditor = {
  /** True when the target is the element being edited (or inside it). */
  isEditing(target: EventTarget | null): boolean;
  /** Ends the edit restoring the original text and sending nothing. */
  cancel(): void;
  dispose(): void;
};

type Session = { el: HTMLElement; key: string; original: string; attr: string | null; nodes: Node[]; data: string[] };

/** Only elements whose children are all text nodes (and that have some) can be edited in place. */
function isTextOnly(el: Element): boolean {
  return el.childNodes.length > 0 && el.children.length === 0 && el.textContent !== '';
}

/**
 * Inline text editing: in edit mode a double click on a text-only element turns on
 * `contenteditable="plaintext-only"`. Enter (no Shift) or blur commits `cf:textCommit` if the text
 * changed; Esc restores the original text and sends nothing.
 */
export function createTextEditor(
  win: Window,
  bridge: Bridge,
  keyOf: (el: Element) => string | null,
): TextEditor {
  const doc = win.document;
  let session: Session | null = null;

  const restoreAttr = (s: Session) => {
    if (s.attr === null) s.el.removeAttribute('contenteditable');
    else s.el.setAttribute('contenteditable', s.attr);
  };

  const end = (commit: boolean) => {
    const s = session;
    if (!s) return;
    session = null;
    const text = s.el.textContent ?? '';
    s.el.removeEventListener('keydown', onKeydown);
    s.el.removeEventListener('focusout', onFocusOut);
    restoreAttr(s);
    if (!commit || text === '') {
      // Put back the very same nodes: frameworks keep references to them.
      s.nodes.forEach((n, i) => {
        if (n instanceof Text) n.data = s.data[i] ?? '';
      });
      if (s.el.childNodes.length !== s.nodes.length || s.nodes.some((n, i) => s.el.childNodes[i] !== n)) {
        s.el.replaceChildren(...s.nodes);
      }
      return;
    }
    if (text !== s.original && bridge.isReady()) bridge.send({ type: 'cf:textCommit', key: s.key, text });
  };

  const onKeydown = (e: Event) => {
    const k = e as KeyboardEvent;
    if (k.isComposing) return;
    if (k.key === 'Enter' && !k.shiftKey) {
      k.preventDefault();
      end(true);
    } else if (k.key === 'Escape') {
      k.preventDefault();
      k.stopPropagation();
      end(false);
    }
  };
  const onFocusOut = () => end(true);

  const onDblClick = (e: Event) => {
    if (session || !bridge.isReady() || bridge.getMode() !== 'edit') return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (!el || !isTextOnly(el)) return;
    const key = keyOf(el);
    if (!key) return;
    const nodes = [...el.childNodes];
    session = {
      el,
      key,
      original: el.textContent ?? '',
      attr: el.getAttribute('contenteditable'),
      nodes,
      data: nodes.map((n) => (n instanceof Text ? n.data : '')),
    };
    el.setAttribute('contenteditable', 'plaintext-only');
    el.addEventListener('keydown', onKeydown);
    el.addEventListener('focusout', onFocusOut);
    el.focus();
    const sel = win.getSelection();
    if (sel) {
      const range = doc.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  // Registered before the picker's own capture listeners: a press outside the element ends the edit first.
  const onOutside = (e: Event) => {
    if (session && !session.el.contains(e.target as Node | null)) end(true);
  };

  const opts = { capture: true } as const;
  doc.addEventListener('dblclick', onDblClick, opts);
  doc.addEventListener('click', onOutside, opts);
  doc.addEventListener('pointerdown', onOutside, opts);

  return {
    isEditing: (t) => !!session && t instanceof Node && session.el.contains(t),
    cancel: () => end(false),
    dispose() {
      end(false);
      doc.removeEventListener('dblclick', onDblClick, opts);
      doc.removeEventListener('click', onOutside, opts);
      doc.removeEventListener('pointerdown', onOutside, opts);
    },
  };
}
