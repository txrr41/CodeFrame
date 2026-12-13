import { computed, onBeforeUnmount, ref, type Ref } from 'vue';
import type { DropSlot, EditOp, InsertNode, NodeRef, Rect, SourceEntry, TreeNode } from '@codeframe/core';
import { placementFor, structuralId } from './structure';

export type DragSource = { kind: 'move'; node: NodeRef } | { kind: 'insert'; node: InsertNode };
export type DragState = { source: DragSource; slot: DropSlot | null; valid: boolean };
export type DropIndicator = { line: Rect; valid: boolean; inside: boolean };

/** Somewhere the pointer can drop: the canvas now (the layers rows later). `probe` asks where a point would land. */
export type DragTarget = {
  containsPoint(clientX: number, clientY: number): boolean;
  probe(clientX: number, clientY: number, dragKey: string | null): void;
};

/** A probe that never answers must not block the next ones for long. */
const PROBE_STALE_MS = 300;

/**
 * Drag state of the editor: moving a node of the page (the runtime reports `dragOver`/`drop`) and
 * inserting a new one from the palette (the pointer is followed here and probed against the targets).
 */
export function useDragController(opts: {
  tree: Ref<TreeNode[]>;
  entries: Ref<Record<string, SourceEntry>>;
  targets: () => DragTarget[];
  send: (op: EditOp) => unknown;
}) {
  const state = ref<DragState | null>(null);
  /** The label that follows the pointer while a palette item is dragged. */
  const ghost = ref<{ x: number; y: number; label: string } | null>(null);
  let inflightAt: number | null = null;
  let waiting: { x: number; y: number } | null = null;
  let current: DragTarget | null = null;
  /** The target the probe in flight was sent to. */
  let probed: DragTarget | null = null;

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
    // Not into itself or its own children; the other element must be in the same file.
    if (!node || !file || contains(node, slot.refKey)) return null;
    return placementFor(ref, slot.position, file, opts.entries.value);
  }

  function set(source: DragSource, slot: DropSlot | null) {
    state.value = { source, slot, valid: !!slot && placeOf(source, slot) !== null };
  }

  const indicator = computed<DropIndicator | null>(() => {
    const s = state.value;
    return s?.slot ? { line: s.slot.line, valid: s.valid, inside: s.slot.position === 'inside' } : null;
  });

  // --- moving a node of the page: the runtime drives it ---

  function onDragOver(key: string, slot: DropSlot | null): void {
    const node = find(key);
    if (!node || !slot) {
      if (state.value?.source.kind === 'move') state.value = null;
      return;
    }
    set({ kind: 'move', node: toRef(node) }, slot);
  }

  function onDrop(key: string, slot: DropSlot): void {
    const node = find(key);
    state.value = null;
    if (!node) return;
    const source: DragSource = { kind: 'move', node: toRef(node) };
    const place = placeOf(source, slot);
    const id = structuralId(node);
    if (place && id) void opts.send({ kind: 'move', id, refId: place.refId, position: place.position });
  }

  // --- inserting from the palette: the pointer drives it ---

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  }

  function begin(node: InsertNode, label: string, x: number, y: number): void {
    state.value = { source: { kind: 'insert', node }, slot: null, valid: false };
    ghost.value = { x, y, label };
    window.addEventListener('keydown', onKeydown, true);
  }

  function probeAt(target: DragTarget, x: number, y: number) {
    inflightAt = Date.now();
    probed = target;
    target.probe(x, y, null);
  }

  function move(x: number, y: number): void {
    const s = state.value;
    if (!s || s.source.kind !== 'insert') return;
    if (ghost.value) ghost.value = { ...ghost.value, x, y };
    const target = opts.targets().find((tg) => tg.containsPoint(x, y)) ?? null;
    if (target !== current) {
      current = target;
      waiting = null;
      // An answer to a probe of the previous target is not an answer for this one.
      inflightAt = null;
      probed = null;
      set(s.source, null);
    }
    if (!target) return;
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
    if (!s || s.source.kind !== 'insert') return;
    // The pointer left the target since the probe: the answer is old.
    if (!current || from !== current) return;
    set(s.source, slot);
    if (waiting && current) {
      const w = waiting;
      waiting = null;
      probeAt(current, w.x, w.y);
    }
  }

  function reset() {
    state.value = null;
    ghost.value = null;
    inflightAt = null;
    probed = null;
    waiting = null;
    current = null;
    window.removeEventListener('keydown', onKeydown, true);
  }

  /** The pointer was released: inserts at the slot when it is valid, else nothing. */
  function end(x: number, y: number): void {
    const s = state.value;
    // Released outside the target the slot belongs to: cancel.
    const inside = !!current && current.containsPoint(x, y);
    if (inside && s?.source.kind === 'insert' && s.slot && s.valid) {
      const place = placeOf(s.source, s.slot);
      if (place) void opts.send({ kind: 'insert', id: place.refId, position: place.position, node: s.source.node });
    }
    reset();
  }

  function cancel(): void {
    reset();
  }

  onBeforeUnmount(reset);

  return { state, indicator, ghost, onDragOver, onDrop, begin, move, onDropSlot, end, cancel };
}
