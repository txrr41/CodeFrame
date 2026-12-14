import type { PreviewSlot, PreviewSource } from '@codeframe/core';

/** Codeframe's accent (the webview's `--cf-accent`): the iframe does not have the webview's CSS variables. */
const ACCENT = '#6D4DFF';
/** A kept preview (after a drop) goes at the latest after this long, even when the page never changes. */
const KEEP_MS = 2000;
const OWN_ATTR = 'data-cf';
const USE_PREFIX = 'data-cf-u-';
const MARK = 'data-cf-preview';
const HIDDEN = 'data-cf-hidden';

const SHEET = `[${HIDDEN}]{display:none!important}
[${MARK}="node"],[${MARK}="node"] *{pointer-events:none!important}
[${MARK}="node"]{outline:2px solid ${ACCENT}!important;outline-offset:-2px}
[${MARK}="node"][data-cf-box]{display:flex;align-items:center;box-sizing:border-box;padding:4px 8px;border:2px dashed ${ACCENT};outline:none!important;color:${ACCENT};font:12px system-ui,sans-serif}`;

export type Preview = {
  /** Shows `source` at `slot`, replacing any preview. Nothing when the reference (or the moved element) is not found. */
  show(source: PreviewSource, slot: PreviewSlot): void;
  /** `keep: false`: removes it now. `keep: true`: leaves it until `appChanged()` or 2000 ms (the drop's result arriving). */
  end(keep: boolean): void;
  /** The page changed: removes a kept preview; an active one stays. */
  appChanged(): void;
  /** True when (x, y) is inside the preview: the drop target must not move under it. */
  holds(x: number, y: number): boolean;
  active(): boolean;
  /** Removes everything, the style sheet included. */
  dispose(): void;
};

/** True for the nodes the preview adds (the copy, anything inside it, its style sheet): not part of the app. */
export function isPreviewNode(n: Node): boolean {
  const el = n instanceof Element ? n : n.parentElement;
  return !!el?.closest(`[${MARK}]`);
}

function stripIds(root: Element): void {
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) if (a.name === OWN_ATTR || a.name.startsWith(USE_PREFIX)) el.removeAttribute(a.name);
  }
}

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export function createPreview(doc: Document, elementByKey: (key: string) => Element | null): Preview {
  let sheet: HTMLStyleElement | null = null;
  let node: Element | null = null;
  let hidden: Element | null = null;
  let kept = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
    node?.remove();
    node = null;
    hidden?.removeAttribute(HIDDEN);
    hidden = null;
    kept = false;
  };

  const ensureSheet = () => {
    if (sheet?.isConnected) return;
    sheet = doc.createElement('style');
    sheet.setAttribute(MARK, 'sheet');
    sheet.textContent = SHEET;
    (doc.head ?? doc.documentElement).appendChild(sheet);
  };

  const copyOf = (el: Element) => {
    const c = el.cloneNode(true) as Element;
    stripIds(c);
    return c;
  };

  function build(source: PreviewSource): { el: Element; original: Element | null } | null {
    if (source.kind === 'move') {
      const original = elementByKey(source.key);
      return original ? { el: copyOf(original), original } : null;
    }
    const n = source.node;
    if (n.type === 'element') {
      const el = doc.createElement(n.tag);
      if (n.text !== null) el.textContent = n.text;
      return { el, original: null };
    }
    const sample = source.sampleKey === null ? null : elementByKey(source.sampleKey);
    if (sample && visible(sample)) return { el: copyOf(sample), original: null };
    const box = doc.createElement('div');
    box.setAttribute('data-cf-box', '');
    (box as HTMLElement).style.minHeight = '32px';
    box.textContent = source.label;
    return { el: box, original: null };
  }

  return {
    show(source, slot) {
      clear();
      const ref = elementByKey(slot.refKey);
      const built = ref ? build(source) : null;
      if (!ref || !built) return;
      ensureSheet();
      const el = built.el;
      el.setAttribute(MARK, 'node');
      if (slot.position === 'before') ref.before(el);
      else if (slot.position === 'after') ref.after(el);
      else ref.append(el);
      node = el;
      if (built.original) {
        built.original.setAttribute(HIDDEN, '');
        hidden = built.original;
      }
    },
    end(keep) {
      if (!keep || !node) return clear();
      kept = true;
      clearTimeout(timer);
      timer = setTimeout(clear, KEEP_MS);
    },
    appChanged() {
      if (kept) clear();
    },
    holds(x, y) {
      if (!node || kept) return false;
      const r = node.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
    active: () => node !== null && !kept,
    dispose() {
      clear();
      sheet?.remove();
      sheet = null;
    },
  };
}
