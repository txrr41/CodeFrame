import type { NodeRef } from '@codeframe/core';

/**
 * The id that names a node: its own element id, else the outermost component use.
 * Same rule as the runtime's keys; the overlay label and the inspector both use it.
 */
export function primaryId(node: Pick<NodeRef, 'ownId' | 'useIds'> | null | undefined): string | undefined {
  return node ? (node.ownId ?? node.useIds[0]) : undefined;
}
