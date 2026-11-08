const FORCE_MARK = 'data-cf-force';

/** The runtime's own forced-state marks (attribute on the element, generated sheet in the head). */
function isOwnMutation(r: MutationRecord): boolean {
  if (r.type === 'attributes') return !!r.attributeName?.startsWith(FORCE_MARK);
  if (r.type !== 'childList') return false;
  const nodes = [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)];
  return nodes.length > 0 && nodes.every((n) => n instanceof Element && n.hasAttribute(FORCE_MARK));
}

export type InspectWatcher = {
  watch(key: string, el: Element): void;
  stop(): void;
  /** Key being watched, or null. */
  key(): string | null;
};

/**
 * While an element is inspected, any change that can alter what the panel shows (its attributes,
 * text or children, or a stylesheet in the head after a CSS hot update) re-sends its inspection,
 * debounced. Edits that touch only attributes or CSS do not change the tree, so `cf:tree` alone
 * would leave the panel stale.
 */
export function createInspectWatcher(doc: Document, resend: (key: string, el: Element) => void, delay = 100): InspectWatcher {
  let observer: MutationObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watched: string | null = null;

  const stop = () => {
    observer?.disconnect();
    observer = undefined;
    watched = null;
    clearTimeout(timer);
    timer = undefined;
  };

  return {
    watch(key, el) {
      stop();
      watched = key;
      observer = new MutationObserver((records) => {
        if (records.every(isOwnMutation)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          resend(key, el);
        }, delay);
      });
      const opts = { attributes: true, characterData: true, childList: true, subtree: true };
      observer.observe(el, opts);
      observer.observe(doc.head, opts);
    },
    stop,
    key: () => watched,
  };
}
