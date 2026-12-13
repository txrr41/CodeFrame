import type { DropSlot } from '@codeframe/core';
import type { Bridge } from './bridge.js';
import { dropSlotAt } from './drop.js';

const THRESHOLD = 4;

export type DraggerOpts = {
  selected: () => Element | null;
  keyOf: (el: Element) => string | null;
  isEditing: (t: EventTarget | null) => boolean;
};

type Session = { el: Element; key: string; x0: number; y0: number; x: number; y: number; dragging: boolean; slot: DropSlot | null };

/** Drags the selected element in the canvas. Listens on the window in capture, before the picker. */
export function createDragger(win: Window, bridge: Bridge, opts: DraggerOpts): { dispose(): void } {
  const doc = win.document;
  let session: Session | null = null;
  let frame = 0;
  let swallowClick = false;

  const active = () => bridge.isReady() && bridge.getMode() === 'edit';
  const compute = (s: Session) => dropSlotAt(doc, s.x, s.y, s.el, (el) => opts.keyOf(el));

  const cancelFrame = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = () => {
    frame = 0;
    if (!session?.dragging) return;
    session.slot = compute(session);
    bridge.send({ type: 'cf:dragOver', key: session.key, slot: session.slot });
  };

  const end = () => {
    cancelFrame();
    session = null;
  };

  const onDown = (e: Event) => {
    const m = e as MouseEvent;
    if (!active() || m.button !== 0 || opts.isEditing(e.target)) return;
    const el = opts.selected();
    const key = el && opts.keyOf(el);
    if (!el || !key || !(e.target instanceof Node) || !el.contains(e.target)) return;
    swallowClick = false;
    session = { el, key, x0: m.clientX, y0: m.clientY, x: m.clientX, y: m.clientY, dragging: false, slot: null };
  };

  const onMove = (e: Event) => {
    const m = e as MouseEvent;
    if (!session) return;
    if (!active()) return end();
    session.x = m.clientX;
    session.y = m.clientY;
    if (!session.dragging) {
      if (Math.hypot(session.x - session.x0, session.y - session.y0) <= THRESHOLD) return;
      session.dragging = true;
    }
    e.preventDefault();
    if (!frame) frame = win.requestAnimationFrame(tick);
  };

  const onUp = (e: Event) => {
    const s = session;
    if (!s) return;
    end();
    if (!s.dragging) return;
    const m = e as MouseEvent;
    s.x = m.clientX;
    s.y = m.clientY;
    s.slot = compute(s);
    // The click that follows the pointerup must not select.
    swallowClick = true;
    if (s.slot) bridge.send({ type: 'cf:drop', key: s.key, slot: s.slot });
    else bridge.send({ type: 'cf:dragOver', key: s.key, slot: null });
  };

  const onKey = (e: Event) => {
    if ((e as KeyboardEvent).key !== 'Escape' || !session?.dragging) return;
    const s = session;
    end();
    swallowClick = true;
    e.preventDefault();
    e.stopPropagation();
    bridge.send({ type: 'cf:dragOver', key: s.key, slot: null });
  };

  const onClick = (e: Event) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const cap = { capture: true } as const;
  win.addEventListener('pointerdown', onDown, cap);
  win.addEventListener('pointermove', onMove, cap);
  win.addEventListener('pointerup', onUp, cap);
  win.addEventListener('keydown', onKey, cap);
  win.addEventListener('click', onClick, cap);

  return {
    dispose() {
      end();
      win.removeEventListener('pointerdown', onDown, cap);
      win.removeEventListener('pointermove', onMove, cap);
      win.removeEventListener('pointerup', onUp, cap);
      win.removeEventListener('keydown', onKey, cap);
      win.removeEventListener('click', onClick, cap);
    },
  };
}
