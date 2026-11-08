import type { NodeRef, Rect } from '@codeframe/core';
import type { Bridge } from './bridge.js';
import { computeKeys, isRelevantMutation, primaryId, readIds } from './ids.js';

export type Picker = {
  selectByKey(key: string | null): void;
  clearHover(): void;
  /** Element for a key of the current document, or null. */
  elementByKey(key: string): Element | null;
  /** Key of an element of the current document, or null. */
  keyOf(el: Element): string | null;
  /** Re-sends rects for the selected and hovered elements (one per frame). */
  scheduleRects(): void;
  dispose(): void;
};

type Tracked = { el: Element; key: string };

function toRef(t: Tracked): NodeRef {
  const { ownId, useIds } = readIds(t.el);
  const ref: NodeRef = { key: t.key, useIds };
  if (ownId !== undefined) ref.ownId = ownId;
  return ref;
}

function rectOf(el: Element): Rect | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function createPicker(
  win: Window,
  bridge: Bridge,
  /** Called with the newly selected key (null when nothing is selected), even when it did not change. */
  onSelectionChange?: (key: string | null) => void,
  /** True when the event target is inside an element being edited in place: the app keeps the event. */
  isEditing?: (target: EventTarget | null) => boolean,
): Picker {
  const doc = win.document;
  let hovered: Tracked | null = null;
  let selected: Tracked | null = null;
  let frame = 0;

  // Key map for the whole document, rebuilt lazily after DOM changes (never per pointer event).
  let keys: Map<Element, string> | null = null;
  const getKeys = () => (keys ??= computeKeys(doc));

  const active = () => bridge.isReady() && bridge.getMode() === 'edit';

  /** Nearest element (itself or ancestor) that has an id. Cheap: no document scan. */
  const taggedFrom = (target: EventTarget | null): Element | null => {
    for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
      if (primaryId(readIds(el))) return el;
    }
    return null;
  };

  const track = (el: Element | null): Tracked | null => {
    const key = el && getKeys().get(el);
    return el && key ? { el, key } : null;
  };

  const sendRect = (t: Tracked | null) => {
    if (t) bridge.send({ type: 'cf:rect', key: t.key, rect: rectOf(t.el) });
  };

  /** Re-validates a tracked element; reports rect null for the old key when it is gone. */
  const refresh = (t: Tracked | null): Tracked | null => {
    if (!t) return null;
    const key = t.el.isConnected ? getKeys().get(t.el) : undefined;
    if (key) return key === t.key ? t : { el: t.el, key };
    bridge.send({ type: 'cf:rect', key: t.key, rect: null });
    return null;
  };

  const setHover = (el: Element | null) => {
    if (el === (hovered?.el ?? null)) return;
    hovered = track(el);
    bridge.send({ type: 'cf:hover', node: hovered ? toRef(hovered) : null });
    sendRect(hovered);
  };

  const onPointerMove = (e: Event) => {
    if (active()) setHover(taggedFrom(e.target));
  };

  const onPointerLeave = () => {
    if (active()) setHover(null);
  };

  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const onClick = (e: Event) => {
    if (!active() || isEditing?.(e.target)) return;
    swallow(e);
    selected = track(taggedFrom(e.target));
    sendRect(selected);
    onSelectionChange?.(selected?.key ?? null);
    bridge.send({ type: 'cf:select', node: selected ? toRef(selected) : null });
  };

  // Other activations that would act on the app instead of selecting.
  const onBlocked = (e: Event) => {
    if (active() && !isEditing?.(e.target)) swallow(e);
  };

  const flushRects = () => {
    frame = 0;
    if (!bridge.isReady()) return;
    selected = refresh(selected);
    hovered = refresh(hovered);
    sendRect(selected);
    if (hovered && hovered.el !== selected?.el) sendRect(hovered);
  };

  const scheduleRects = () => {
    if (frame || !bridge.isReady() || (!selected && !hovered)) return;
    frame = win.requestAnimationFrame(flushRects);
  };

  const observer = new MutationObserver((records) => {
    if (!records.some(isRelevantMutation)) return;
    keys = null;
    scheduleRects();
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true });

  const opts = { capture: true } as const;
  const blocked = ['submit', 'auxclick', 'mousedown', 'pointerdown'] as const;
  doc.addEventListener('pointermove', onPointerMove, opts);
  doc.addEventListener('pointerleave', onPointerLeave, opts);
  doc.addEventListener('click', onClick, opts);
  for (const type of blocked) doc.addEventListener(type, onBlocked, opts);
  win.addEventListener('scroll', scheduleRects, { capture: true, passive: true });
  win.addEventListener('resize', scheduleRects, { passive: true });

  return {
    selectByKey(key) {
      const el = key === null ? null : ([...getKeys()].find(([, k]) => k === key)?.[0] ?? null);
      selected = track(el);
      sendRect(selected);
      onSelectionChange?.(selected?.key ?? null);
    },
    keyOf: (el) => getKeys().get(el) ?? null,
    elementByKey: (key) => [...getKeys()].find(([, k]) => k === key)?.[0] ?? null,
    clearHover() {
      setHover(null);
    },
    scheduleRects,
    dispose() {
      if (frame) win.cancelAnimationFrame(frame);
      observer.disconnect();
      doc.removeEventListener('pointermove', onPointerMove, opts);
      doc.removeEventListener('pointerleave', onPointerLeave, opts);
      doc.removeEventListener('click', onClick, opts);
      for (const type of blocked) doc.removeEventListener(type, onBlocked, opts);
      win.removeEventListener('scroll', scheduleRects, { capture: true });
      win.removeEventListener('resize', scheduleRects);
    },
  };
}
