const ATTR = 'data-cf';

type VueProps = Record<string, unknown> | null | undefined;
type VueInstance = {
  subTree?: { el?: unknown } | null;
  vnode?: { props?: VueProps } | null;
  parent?: VueInstance | null;
};
/** Vue dev-build internals; absent in production builds, so everything is optional. */
type VueElement = Element & { __vnode?: { props?: VueProps } | null; __vueParentComponent?: VueInstance | null };

function idFrom(props: VueProps): string | undefined {
  const v = props?.[ATTR];
  return typeof v === 'string' && v ? v : undefined;
}

export type ElementIds = { ownId?: string; useIds: string[] };

export function readIds(el: Element): ElementIds {
  const v = el as VueElement;

  // Component instances whose root element is `el`, innermost first.
  const useIds: string[] = [];
  let isComponentRoot = false;
  for (let inst = v.__vueParentComponent; inst && inst.subTree?.el === el; inst = inst.parent) {
    isComponentRoot = true;
    const id = idFrom(inst.vnode?.props);
    if (id) useIds.unshift(id);
  }

  // The vnode holds the element's own id even when a parent's fallthrough attribute
  // overwrote the DOM attribute. Without it, the attribute is only trustworthy when
  // the element is not a component root.
  let ownId: string | undefined;
  if (v.__vnode) ownId = idFrom(v.__vnode.props);
  if (ownId === undefined && !isComponentRoot) ownId = el.getAttribute(ATTR) || undefined;

  return { ownId, useIds };
}

export function primaryId(ids: ElementIds): string | undefined {
  return ids.ownId ?? ids.useIds[0];
}

/** Keys of every element with an id in the document, in document order. */
export function computeKeys(doc: Document): Map<Element, string> {
  const counters = new Map<string, number>();
  const keys = new Map<Element, string>();
  for (const el of doc.querySelectorAll('*')) {
    const id = primaryId(readIds(el));
    if (!id) continue;
    const n = counters.get(id) ?? 0;
    counters.set(id, n + 1);
    keys.set(el, `${id}#${n}`);
  }
  return keys;
}

export function keyOf(el: Element): string {
  const key = computeKeys(el.ownerDocument).get(el);
  if (key) return key;
  // Detached element or no id: still produce a stable-looking key.
  return `${primaryId(readIds(el)) ?? ''}#0`;
}
