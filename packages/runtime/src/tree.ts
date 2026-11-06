import type { TreeNode } from '@codeframe/core';
import { computeKeys, primaryId, readIds } from './ids.js';

/** Elements with an id become nodes; children without an id are flattened into the nearest ancestor with one. */
export function buildTree(root: Element): TreeNode[] {
  const keys = computeKeys(root.ownerDocument);

  const walk = (parent: Element): TreeNode[] => {
    const out: TreeNode[] = [];
    for (const child of parent.children) {
      const ids = readIds(child);
      const key = keys.get(child);
      if (key && primaryId(ids)) {
        const node: TreeNode = { key, ownId: ids.ownId, useIds: ids.useIds, children: walk(child) };
        if (node.ownId === undefined) delete node.ownId;
        out.push(node);
      } else {
        out.push(...walk(child));
      }
    }
    return out;
  };

  return walk(root);
}
