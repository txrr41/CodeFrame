import { computed, onBeforeUnmount, ref, type Ref } from 'vue';
import type { DropSlot, EditOp, InsertNode, NodeRef, Placement, PreviewSlot, PreviewSource, Rect, SourceEntry, TreeNode } from '@codeframe/core';
import { placementFor, sampleKeyFor, structuralId } from './structure';

export type DragSource = { kind: 'move'; node: NodeRef } | { kind: 'insert'; node: InsertNode };
export type DragState = { source: DragSource; slot: DropSlot | null; valid: boolean; /** The slot is a layers row, not a place in the canvas. */ onRows?: boolean };
export type DropIndicator = { line: Rect; valid: boolean; inside: boolean };

/** Somewhere the pointer can drop: the canvas now (the layers rows later). `probe` asks where a point would land. */
export type DragTarget = {
  containsPoint(clientX: number, clientY: number): boolean;
  probe(clientX: number, clientY: number, dragKey: string | null): void;
  /** A target that answers at once (the layers rows) gives the slot under the point instead of being probed. */
  slotAt?(clientX: number, clientY: number): { refKey: string; position: Placement } | null;
};

const NO_LINE: Rect = { x: 0, y: 0, width: 0, height: 0 };
/** Thickness of an insertion line, as the runtime draws it. */
const LINE = 2;

/** A probe that never answers must not block the next ones for long. */
const PROBE_STALE_MS = 300;
/** How long the pointer rests on a tab before it opens. */
const SPRING_MS = 400;

/**
 * Drag state of the editor: moving a node of the page (the runtime reports `dragOver`/`drop`) and
 * inserting a new one from the palette (the pointer is followed here and probed against the targets).
 */
export function useDragController(opts: {
  tree: Ref<TreeNode[]>;
  entries: Ref<Record<string, SourceEntry>>;
  targets: () => DragTarget[];
  /** Resolves true when the edit was written; false when it failed or waits for a confirmation. */
  send: (op: EditOp) => Promise<boolean>;
  /** The live preview in the page: where the dragged element would land, while the slot is valid. */
  preview?: { show(source: PreviewSource, slot: PreviewSlot | null): void; end(keep: boolean): void };
  /** Tabs that open when the pointer rests on them during a drag. */
  spring?: { at(clientX: number, clientY: number): string | null; activate(id: string): void };
}) {
  const state = ref<DragState | null>(null);
  /** The label that follows the pointer while a palette item is dragged. */
  const ghost = ref<{ x: number; y: number; label: string } | null>(null);
  let inflightAt: number | null = null;
  let waiting: { x: number; y: number } | null = null;
  let current: DragTarget | null = null;
  /** The target the probe in flight was sent to. */
  let probed: DragTarget | null = null;
  /** The pointer drives this drag (palette or layers), not the runtime. */
  let pointerDriven = false;
  /** The label of the item dragged from the palette (shown by a preview box). */
  let dragLabel = '';
  /** What the page shows now, as a key, or null: messages go out only on a change. */
  let shown: string | null = null;
  /** The tab the pointer rests on, waiting to open. */
  const spring = ref<string | null>(null);
  let springTimer: ReturnType<typeof setTimeout> | undefined;
  function clearSpring() {
    clearTimeout(springTimer);
    spring.value = null;
  }
  function trackSpring(x: number, y: number) {
    const id = opts.spring?.at(x, y) ?? null;
    if (id === spring.value) return;
    clearSpring();
    if (!id) return;
    spring.value = id;
    springTimer = setTimeout(() => {
      spring.value = null;
      opts.spring?.activate(id);
    }, SPRING_MS);
  }

  function find(key: string, nodes: TreeNode[] = opts.tree.value): TreeNode | null {
    for (const n of nodes) {
      if (n.key === key) return n;
      const hit = find(key, n.children);
      if (hit) return hit;
    }
    return null;
  }
  const contains = (n: TreeNode, key: string): boolean => n.key === key || n.children.some((c) => contains(c, key));
  const toRef = (n: TreeNode): NodeRef => (n.ownId === undefined ? { key: n.key, useIds: n.useIds } : { key: n.key, ownId: n.ownId, useIds: n.useIds });

  /** Where the slot is in the code for `source`, or null when it cannot go there. */
  function placeOf(source: DragSource, slot: DropSlot) {
    const ref = find(slot.refKey);
    if (!ref) return null;
    if (source.kind === 'insert') return placementFor(ref, slot.position, null, opts.entries.value);
    const node = find(source.node.key);
    const id = node ? structuralId(node) : undefined;
    const file = id ? opts.entries.value[id]?.file : undefined;
    // Not into itself, its own children or another instance of itself (a v-for item); same file only.
    if (!node || !file || contains(node, slot.refKey) || structuralId(ref) === id) return null;
    return placementFor(ref, slot.position, file, opts.entries.value);
  }

  /**
   * Nothing goes inside the root of a component (as with a click): such a slot becomes `after` its use, drawn as a
   * line under the box.
   */
  function atInstance(slot: DropSlot): DropSlot {
    if (slot.position !== 'inside' || !find(slot.refKey)?.useIds.length) return slot;
    const l = slot.line;
    return { ...slot, position: 'after', line: { x: l.x, y: l.y + l.height - LINE, width: l.width, height: LINE } };
  }

  function previewSource(source: DragSource): PreviewSource {
    if (source.kind === 'move') return { kind: 'move', key: source.node.key };
    const node = source.node;
    const sampleKey = node.type === 'component' ? sampleKeyFor(node.name, opts.tree.value, opts.entries.value) : null;
    return { kind: 'insert', node, label: dragLabel, sampleKey };
  }

  /**
   * Brings the page's preview in line with the state: shown while the slot is valid. Without a valid slot a moved
   * element stays lifted (hidden, no copy) until the drag ends, so the page does not jump; a palette item shows nothing.
   */
  function syncPreview() {
    const s = state.value;
    const valid = !!s?.slot && s.valid;
    if (!s || (!valid && s.source.kind !== 'move')) return endPreview(false);
    const source = previewSource(s.source);
    const slot: PreviewSlot | null = valid ? { refKey: s.slot!.refKey, position: s.slot!.position } : null;
    const key = JSON.stringify([source, slot]);
    if (key === shown) return;
    shown = key;
    opts.preview?.show(source, slot);
  }
  function endPreview(keep: boolean) {
    if (shown === null) return;
    shown = null;
    opts.preview?.end(keep);
  }

  /** Sends the drop's edit; the preview stays until the page shows the result, or goes if the edit is not written. */
  function commit(op: EditOp) {
    endPreview(true);
    void opts.send(op).then((ok) => {
      if (!ok) opts.preview?.end(false);
    });
  }

  function set(source: DragSource, slot: DropSlot | null, onRows = false) {
    state.value = { source, slot, valid: !!slot && placeOf(source, slot) !== null, ...(onRows ? { onRows } : {}) };
    syncPreview();
  }

  const indicator = computed<DropIndicator | null>(() => {
    const s = state.value;
    // A valid slot in the canvas is shown by the live preview in the page; only an invalid one gets a mark here.
    return s?.slot && !s.onRows && !s.valid ? { line: s.slot.line, valid: false, inside: s.slot.position === 'inside' } : null;
  });

  /** The layers row under the pointer and where in it the drop would go, to show on that row. */
  const rowDrop = computed<{ key: string; position: Placement; valid: boolean } | null>(() => {
    const s = state.value;
    return s?.slot && s.onRows ? { key: s.slot.refKey, position: s.slot.position, valid: s.valid } : null;
  });

  // --- moving a node of the page: the runtime drives it ---

  function onDragOver(key: string, slot: DropSlot | null): void {
    const node = find(key);
    if (!node) {
      if (state.value?.source.kind === 'move') state.value = null;
      syncPreview();
      return;
    }
    // No slot under the pointer: the move goes on (the element stays lifted), nothing is marked.
    set({ kind: 'move', node: toRef(node) }, slot && atInstance(slot));
  }

  /** The page ended its drag without a drop: the element comes back, nothing is marked. */
  function onDragCancel(): void {
    if (state.value?.source.kind !== 'move' || pointerDriven) return;
    state.value = null;
    endPreview(false);
  }

  function onDrop(key: string, dropped: DropSlot): void {
    const node = find(key);
    const slot = atInstance(dropped);
    state.value = null;
    if (!node) return endPreview(false);
    const source: DragSource = { kind: 'move', node: toRef(node) };
    const place = placeOf(source, slot);
    const id = structuralId(node);
    if (place && id) commit({ kind: 'move', id, refId: place.refId, position: place.position });
    else endPreview(false);
  }

  // --- inserting from the palette: the pointer drives it ---

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  }

  // Once a drag has started the window follows the pointer (capture phase), so ending it never depends on the
  // element that started it: the spring-loaded tab hides the palette item, and a hidden element may lose the capture.
  let tracking = false;
  const onWindowMove = (e: PointerEvent) => step(e.clientX, e.clientY);
  const onWindowUp = (e: PointerEvent) => finish(e.clientX, e.clientY);
  const onWindowCancel = () => reset();
  function listen() {
    tracking = true;
    window.addEventListener('pointermove', onWindowMove, true);
    window.addEventListener('pointerup', onWindowUp, true);
    window.addEventListener('pointercancel', onWindowCancel, true);
  }
  function unlisten() {
    tracking = false;
    window.removeEventListener('pointermove', onWindowMove, true);
    window.removeEventListener('pointerup', onWindowUp, true);
    window.removeEventListener('pointercancel', onWindowCancel, true);
  }

  function start(source: DragSource, label: string, x: number, y: number): void {
    reset();
    pointerDriven = true;
    dragLabel = label;
    state.value = { source, slot: null, valid: false };
    ghost.value = { x, y, label };
    window.addEventListener('keydown', onKeydown, true);
    listen();
    step(x, y);
  }

  function begin(node: InsertNode, label: string, x: number, y: number): void {
    start({ kind: 'insert', node }, label, x, y);
  }

  /** Dragging a layers row: it moves a node of the page. */
  function beginMove(key: string, label: string, x: number, y: number): void {
    const node = find(key);
    if (node) start({ kind: 'move', node: toRef(node) }, label, x, y);
  }

  function probeAt(target: DragTarget, x: number, y: number) {
    inflightAt = Date.now();
    probed = target;
    target.probe(x, y, null);
  }

  /** The pointer moved, as the panels report it: the window listeners already follow it while a drag is on. */
  function move(x: number, y: number): void {
    if (!tracking) step(x, y);
  }

  function step(x: number, y: number): void {
    const s = state.value;
    if (!s || !pointerDriven) return;
    if (ghost.value) ghost.value = { ...ghost.value, x, y };
    trackSpring(x, y);
    // Moving a node from the layers has no probe: only the targets that answer at once count.
    const target = opts.targets().find((tg) => (s.source.kind === 'insert' || tg.slotAt) && tg.containsPoint(x, y)) ?? null;
    if (target !== current) {
      current = target;
      waiting = null;
      // An answer to a probe of the previous target is not an answer for this one.
      inflightAt = null;
      probed = null;
      set(s.source, null);
    }
    if (!target) return;
    if (target.slotAt) {
      const at = target.slotAt(x, y);
      set(s.source, at ? { ...at, line: NO_LINE } : null, true);
      return;
    }
    // At most one probe in flight; the latest position waits for its answer.
    if (inflightAt !== null && Date.now() - inflightAt < PROBE_STALE_MS) waiting = { x, y };
    else probeAt(target, x, y);
  }

  /** The (latest) answer of a probe. */
  function onDropSlot(slot: DropSlot | null): void {
    const s = state.value;
    const from = probed;
    inflightAt = null;
    probed = null;
    if (!s || !pointerDriven || s.source.kind !== 'insert') return;
    // The pointer left the target since the probe: the answer is old.
    if (!current || from !== current) return;
    set(s.source, slot && atInstance(slot));
    if (waiting && current) {
      const w = waiting;
      waiting = null;
      probeAt(current, w.x, w.y);
    }
  }

  function reset() {
    state.value = null;
    endPreview(false);
    ghost.value = null;
    inflightAt = null;
    probed = null;
    waiting = null;
    current = null;
    pointerDriven = false;
    clearSpring();
    window.removeEventListener('keydown', onKeydown, true);
    unlisten();
  }

  /** The pointer was released, as the panels report it: the window listeners already end a drag that is on. */
  function end(x: number, y: number): void {
    if (!tracking) finish(x, y);
  }

  /** The element that started the drag lost the pointer capture: only a fallback, the window listeners end the drag. */
  function lost(): void {
    if (!tracking && pointerDriven) reset();
  }

  /** The pointer was released: inserts at the slot when it is valid, else nothing. */
  function finish(x: number, y: number): void {
    const s = state.value;
    // Released outside the target the slot belongs to: cancel.
    const inside = !!current && current.containsPoint(x, y);
    if (inside && pointerDriven && s?.slot && s.valid) {
      const place = placeOf(s.source, s.slot);
      if (place && s.source.kind === 'insert') commit({ kind: 'insert', id: place.refId, position: place.position, node: s.source.node });
      else if (place && s.source.kind === 'move') {
        const node = find(s.source.node.key);
        const id = node ? structuralId(node) : undefined;
        if (id) commit({ kind: 'move', id, refId: place.refId, position: place.position });
      }
    }
    reset();
  }

  function cancel(): void {
    reset();
  }

  onBeforeUnmount(reset);

  return { state, indicator, ghost, spring, rowDrop, onDragOver, onDragCancel, onDrop, begin, beginMove, move, onDropSlot, end, lost, cancel };
}
