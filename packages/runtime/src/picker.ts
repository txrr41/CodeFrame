import type { NodeRef, Rect } from '@codeframe/core';
import type { Bridge } from './bridge.js';
import { computeKeys, primaryId, readIds } from './ids.js';

export type Picker = {
  selectByKey(key: string | null): void;
  clearHover(): void;
  /** Re-sends rects for the selected and hovered elements (one per frame). */
  scheduleRects(): void;
  dispose(): void;
};

function toRef(el: Element, keys: Map<Element, string>): NodeRef | null {
  const key = keys.get(el);
  if (!key) return null;
  const { ownId, useIds } = readIds(el);
  const ref: NodeRef = { key, useIds };
  if (ownId !== undefined) ref.ownId = ownId;
  return ref;
}

function rectOf(el: Element): Rect | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function createPicker(win: Window, bridge: Bridge): Picker {
  const doc = win.document;
  let hovered: Element | null = null;
  let selected: Element | null = null;
  let frame = 0;

  const active = () => bridge.isReady() && bridge.getMode() === 'edit';

  /** Nearest element (itself or ancestor) that has an id. */
  const taggedFrom = (target: EventTarget | null, keys: Map<Element, string>): Element | null => {
    for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
      if (keys.has(el)) return el;
    }
    return null;
  };

  const sendRect = (el: Element | null) => {
    if (!el) return;
    const key = computeKeys(doc).get(el);
    if (key) bridge.send({ type: 'cf:rect', key, rect: rectOf(el) });
  };

  const setHover = (el: Element | null) => {
    if (el === hovered) return;
    hovered = el;
    const keys = computeKeys(doc);
    bridge.send({ type: 'cf:hover', node: el ? toRef(el, keys) : null });
    sendRect(el);
  };

  const onPointerMove = (e: Event) => {
    if (!active()) return;
    setHover(taggedFrom(e.target, computeKeys(doc)));
  };

  const onPointerLeave = () => {
    if (active()) setHover(null);
  };

  const onClick = (e: Event) => {
    if (!active()) return;
    e.preventDefault();
    e.stopPropagation();
    const keys = computeKeys(doc);
    const el = taggedFrom(e.target, keys);
    selected = el;
    sendRect(el);
    bridge.send({ type: 'cf:select', node: el ? toRef(el, keys) : null });
  };

  const onSubmit = (e: Event) => {
    if (!active()) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const flushRects = () => {
    frame = 0;
    if (!bridge.isReady()) return;
    sendRect(selected);
    if (hovered && hovered !== selected) sendRect(hovered);
  };

  const scheduleRects = () => {
    if (frame || !bridge.isReady() || (!selected && !hovered)) return;
    frame = win.requestAnimationFrame(flushRects);
  };

  const opts = { capture: true } as const;
  doc.addEventListener('pointermove', onPointerMove, opts);
  doc.addEventListener('pointerleave', onPointerLeave, opts);
  doc.addEventListener('click', onClick, opts);
  doc.addEventListener('submit', onSubmit, opts);
  win.addEventListener('scroll', scheduleRects, { capture: true, passive: true });
  win.addEventListener('resize', scheduleRects, { passive: true });

  return {
    selectByKey(key) {
      if (key === null) {
        selected = null;
        return;
      }
      const el = [...computeKeys(doc)].find(([, k]) => k === key)?.[0] ?? null;
      selected = el;
      sendRect(el);
    },
    clearHover() {
      setHover(null);
    },
    scheduleRects,
    dispose() {
      if (frame) win.cancelAnimationFrame(frame);
      doc.removeEventListener('pointermove', onPointerMove, opts);
      doc.removeEventListener('pointerleave', onPointerLeave, opts);
      doc.removeEventListener('click', onClick, opts);
      doc.removeEventListener('submit', onSubmit, opts);
      win.removeEventListener('scroll', scheduleRects, { capture: true });
      win.removeEventListener('resize', scheduleRects);
    },
  };
}
