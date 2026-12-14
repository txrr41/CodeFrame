/** Id of an element (written by the Vue adapter): `data-cf="<id>"`. */
const OWN_ATTR = 'data-cf';
/** Component use site (valueless, falls through to the component's root element): `data-cf-u-<id>`. */
const USE_PREFIX = 'data-cf-u-';

type VueProps = Record<string, unknown> | null | undefined;
type VueInstance = {
  subTree?: { el?: unknown } | null;
  vnode?: { props?: VueProps } | null;
  parent?: VueInstance | null;
};
/** Vue dev-build internals; absent in production builds, so everything is optional. */
type VueElement = Element & { __vueParentComponent?: VueInstance | null };

/** True for attributes that carry Codeframe ids (used to filter DOM mutations). */
export function isIdAttribute(name: string | null): boolean {
  return name === OWN_ATTR || (name !== null && name.startsWith(USE_PREFIX));
}

/** Node added/removed, or an id attribute changed. */
export function isRelevantMutation(r: MutationRecord): boolean {
  if (r.type === 'childList') {
    // Our own nodes coming and going (forced-state sheet, live drag preview) are not an app change.
    const nodes = [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)];
    return !(nodes.length > 0 && nodes.every((n) => n instanceof Element && (n.hasAttribute('data-cf-force') || n.closest('[data-cf-preview]') !== null)));
  }
  return r.type === 'attributes' && isIdAttribute(r.attributeName);
}

function useIdsInProps(props: VueProps): string[] {
  return props ? Object.keys(props).filter((k) => k.startsWith(USE_PREFIX)).map((k) => k.slice(USE_PREFIX.length)) : [];
}

export type ElementIds = { ownId?: string; useIds: string[] };

/**
 * `ownId`: the element's own `data-cf`. `useIds`: every component use site whose instance is rooted
 * at this element, outermost first (the `data-cf-u-*` attributes that fell through to it).
 */
export function readIds(el: Element): ElementIds {
  const ownId = el.getAttribute(OWN_ATTR) || undefined;
  const attrs: string[] = [];
  for (const a of el.attributes) if (a.name.startsWith(USE_PREFIX) && a.name.length > USE_PREFIX.length) attrs.push(a.name.slice(USE_PREFIX.length));
  if (attrs.length === 0) return { ownId, useIds: [] };

  // With Vue dev internals: the instances rooted at `el`, innermost first. Each instance's vnode holds
  // its own use site plus whatever fell through from further out, so walking from the outermost one
  // and keeping only new ids gives outermost -> innermost.
  const chain: VueInstance[] = [];
  for (let inst = (el as VueElement).__vueParentComponent; inst && inst.subTree?.el === el; inst = inst.parent) chain.push(inst);
  const ordered: string[] = [];
  for (let i = chain.length - 1; i >= 0; i--) {
    for (const id of useIdsInProps(chain[i]!.vnode?.props)) if (attrs.includes(id) && !ordered.includes(id)) ordered.push(id);
  }

  // Without internals (production) or for ids the chain did not explain (e.g. forwarded with
  // `v-bind="$attrs"`): Vue merges fall-through attributes after the root's own, so outer use sites
  // come later in attribute order; reversed, that is outermost first.
  const rest = attrs.filter((id) => !ordered.includes(id)).reverse();
  return { ownId, useIds: [...rest, ...ordered] };
}

/** The element's own id, else the outermost component use. Same rule as the webview. */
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
