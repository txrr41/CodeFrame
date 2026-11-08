import type { Bridge } from './bridge.js';

export type TextEditor = {
  /** True when the target is the element being edited (or inside it). */
  isEditing(target: EventTarget | null): boolean;
  /** Ends the edit restoring the original text and sending nothing. */
  cancel(): void;
  /** Puts back the text from before the last commit of `key` (the host did not write it). */
  revert(key: string): void;
  dispose(): void;
};

type Snapshot = { el: HTMLElement; nodes: Node[]; data: string[] };
type Session = Snapshot & { key: string; original: string; attr: string | null };

/** Puts back the very same nodes with their old data: frameworks keep references to them. */
function restore(s: Snapshot): void {
  s.nodes.forEach((n, i) => {
    if (n instanceof Text) n.data = s.data[i] ?? '';
  });
  if (s.el.childNodes.length !== s.nodes.length || s.nodes.some((n, i) => s.el.childNodes[i] !== n)) {
    s.el.replaceChildren(...s.nodes);
  }
}

/** Only elements whose children are all text nodes (and that have some) can be edited in place. */
function isTextOnly(el: Element): boolean {
  return el.childNodes.length > 0 && el.children.length === 0 && el.textContent !== '';
}

/**
 * Inline text editing: in edit mode a double click on a text-only element turns on
 * `contenteditable="plaintext-only"`; an element with no key commits under its nearest keyed ancestor. Enter (no Shift) or blur commits `cf:textCommit` if the text
 * changed; Esc restores the original text and sends nothing. The text from before a commit is kept
 * until the next commit of the same key, so the host can revert it (`cf:textRevert`) when the edit
 * is cancelled or fails.
 */
export function createTextEditor(
  win: Window,
  bridge: Bridge,
  keyOf: (el: Element) => string | null,
): TextEditor {
  const doc = win.document;
  let session: Session | null = null;
  /** Text from before the last commit, per key. */
  const committed = new Map<string, Snapshot>();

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
      restore(s);
      return;
    }
    if (text !== s.original && bridge.isReady()) {
      committed.set(s.key, { el: s.el, nodes: s.nodes, data: s.data });
      bridge.send({ type: 'cf:textCommit', key: s.key, text });
    }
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
    // A library component's inner element (Vuetify's `.v-btn__content`) has no key: the text belongs to
    // the nearest element that has one (its use site).
    let key: string | null = null;
    for (let at: Element | null = el; at && !key; at = at.parentElement) key = keyOf(at);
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
    revert(key) {
      const snap = committed.get(key);
      committed.delete(key);
      if (snap && snap.el.isConnected) restore(snap);
    },
    dispose() {
      end(false);
      committed.clear();
      doc.removeEventListener('dblclick', onDblClick, opts);
      doc.removeEventListener('click', onOutside, opts);
      doc.removeEventListener('pointerdown', onOutside, opts);
    },
  };
}
