import type { NodeRef, Placement, SourceEntry, TreeNode } from '@codeframe/core';

type Ref = Pick<NodeRef, 'ownId' | 'useIds'>;
type Place = { refId: string; position: Placement };

/** Tags that cannot hold children: nothing is inserted `inside` them. */
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

const pascal = (tag: string) => tag.replace(/(^|-)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase());

/** The id structure ops act on: the outermost use site of a component, else the element itself. */
export function structuralId(node: Ref): string | undefined {
  return node.useIds[0] ?? node.ownId;
}

/** The id of the node when it is an element that can hold children; undefined for a component use or a void tag (`<img>`). */
export function containerId(node: Ref, entries: Record<string, SourceEntry>): string | undefined {
  const e = node.ownId ? entries[node.ownId] : undefined;
  return e?.kind === 'element' && !VOID_TAGS.has(e.tag.toLowerCase()) ? node.ownId : undefined;
}

/**
 * Where `position` of `ref` is, or null: no id, or the reference is in another file than `sourceFile`.
 * Nothing goes inside the root of a component (as with a click): it goes after the use instead.
 */
export function placementFor(ref: Ref, position: Placement, sourceFile: string | null, entries: Record<string, SourceEntry>): Place | null {
  if (position === 'inside' && ref.useIds.length) position = 'after';
  const refId = position === 'inside' ? containerId(ref, entries) : structuralId(ref);
  if (!refId) return null;
  if (sourceFile !== null && entries[refId]?.file !== sourceFile) return null;
  return { refId, position };
}

/** The previous (`up`) or next (`down`) sibling to move next to: another element, in the same file. */
export function siblingMove(parentChildren: TreeNode[], node: Ref & { key: string }, dir: 'up' | 'down', entries: Record<string, SourceEntry>): Place | null {
  const mine = structuralId(node);
  const file = mine ? entries[mine]?.file : undefined;
  const at = parentChildren.findIndex((c) => c.key === node.key);
  if (!mine || !file || at < 0) return null;
  const step = dir === 'up' ? -1 : 1;
  for (let i = at + step; i >= 0 && i < parentChildren.length; i += step) {
    const id = structuralId(parentChildren[i]!);
    if (id && id !== mine && entries[id]?.file === file) return { refId: id, position: dir === 'up' ? 'before' : 'after' };
  }
  return null;
}

/** Where a new element goes: inside the selected one when it can hold it, else after it. */
export function insertPlacement(selected: NodeRef | null, entries: Record<string, SourceEntry>): Place | null {
  if (!selected) return null;
  // The root of a component is used from elsewhere: a new element goes after its use, not inside the template.
  const inside = selected.useIds.length ? undefined : containerId(selected, entries);
  if (inside) return { refId: inside, position: 'inside' };
  const id = structuralId(selected);
  return id ? { refId: id, position: 'after' } : null;
}

/** The key of the first node (document order) that is a use of the component `name`: a visible instance to copy for a preview. */
export function sampleKeyFor(name: string, tree: TreeNode[], entries: Record<string, SourceEntry>): string | null {
  const target = pascal(name);
  const walk = (nodes: TreeNode[]): string | null => {
    for (const n of nodes) {
      if (n.useIds.some((id) => entries[id]?.kind === 'component' && pascal(entries[id]!.tag) === target)) return n.key;
      const hit = walk(n.children);
      if (hit) return hit;
    }
    return null;
  };
  return walk(tree);
}

/** How many times the component of `file` is used. */
export function fileUsages(file: string, entries: Record<string, SourceEntry>): number {
  const name = (file.split('/').pop() ?? file).replace(/\.vue$/, '');
  let n = 0;
  for (const e of Object.values(entries)) if (e.kind === 'component' && pascal(e.tag) === name) n++;
  return n;
}

/** Where a drop lands on a layers row: the top quarter is before, the bottom quarter after, the middle inside (or by halves when it cannot hold children). */
export function rowDropPosition(offsetY: number, height: number, canContain: boolean): Placement {
  if (offsetY < height / 4) return 'before';
  if (offsetY >= (height * 3) / 4) return 'after';
  if (canContain) return 'inside';
  return offsetY < height / 2 ? 'before' : 'after';
}
