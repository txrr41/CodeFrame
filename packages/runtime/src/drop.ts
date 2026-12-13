import type { DropSlot, Placement, Rect } from '@codeframe/core';
import { primaryId, readIds } from './ids.js';

type Axis = 'x' | 'y';

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const LINE = 2;

const hasId = (el: Element) => primaryId(readIds(el)) !== undefined;

/** Axis along which the children of `container` flow. */
function childAxis(doc: Document, container: Element | null): Axis {
  if (!container) return 'y';
  const cs = (doc.defaultView ?? window).getComputedStyle(container);
  const d = cs.display;
  if (d === 'grid' || d === 'inline-grid') return 'x';
  if ((d === 'flex' || d === 'inline-flex') && (cs.flexDirection === 'row' || cs.flexDirection === 'row-reverse' || !cs.flexDirection)) return 'x';
  return 'y';
}

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
};

/** Children with an id, flattening untagged ones (as the tree does), without `dragged`. */
function taggedChildren(parent: Element, dragged: Element | null, out: Element[] = []): Element[] {
  for (const child of parent.children) {
    if (child === dragged) continue;
    if (hasId(child)) out.push(child);
    else taggedChildren(child, dragged, out);
  }
  return out;
}

function lineFor(r: Rect, axis: Axis, position: 'before' | 'after'): Rect {
  if (axis === 'y') return { x: r.x, y: position === 'before' ? r.y : r.y + r.height - LINE, width: r.width, height: LINE };
  return { x: position === 'before' ? r.x : r.x + r.width - LINE, y: r.y, width: LINE, height: r.height };
}

function around(ref: Element, axis: Axis, x: number, y: number, keyOf: (el: Element) => string | null): DropSlot | null {
  const refKey = keyOf(ref);
  if (!refKey) return null;
  const r = rectOf(ref);
  const p = axis === 'x' ? x : y;
  const start = axis === 'x' ? r.x : r.y;
  const size = axis === 'x' ? r.width : r.height;
  const position: 'before' | 'after' = p < start + size / 2 ? 'before' : 'after';
  return { refKey, position, line: lineFor(r, axis, position) };
}

/** Where a dragged element would land if dropped at (x, y), or null when nothing with an id is there. */
export function dropSlotAt(
  doc: Document,
  x: number,
  y: number,
  dragged: Element | null,
  keyOf: (el: Element) => string | null,
): DropSlot | null {
  const hit = doc.elementsFromPoint(x, y).find((el) => !dragged || (el !== dragged && !dragged.contains(el)));
  let target: Element | null = hit ?? null;
  while (target && !hasId(target)) target = target.parentElement;
  if (!target) return null;

  const children = taggedChildren(target, dragged);
  if (children.length > 0) {
    const axis = childAxis(doc, target);
    const dist = (el: Element) => {
      const r = rectOf(el);
      const p = axis === 'x' ? x : y;
      const start = axis === 'x' ? r.x : r.y;
      const end = start + (axis === 'x' ? r.width : r.height);
      return p < start ? start - p : p > end ? p - end : 0;
    };
    let best = children[0]!;
    for (const c of children) if (dist(c) < dist(best)) best = c;
    return around(best, axis, x, y, keyOf);
  }

  const axis = childAxis(doc, target.parentElement);
  if (!VOID_TAGS.has(target.tagName.toLowerCase())) {
    const r = rectOf(target);
    const p = axis === 'x' ? x : y;
    const start = axis === 'x' ? r.x : r.y;
    const size = axis === 'x' ? r.width : r.height;
    if (p >= start + size / 4 && p <= start + (size * 3) / 4) {
      const refKey = keyOf(target);
      return refKey ? { refKey, position: 'inside' as Placement, line: r } : null;
    }
  }
  return around(target, axis, x, y, keyOf);
}
