export { locate, describeNode, type Located, type ElementNode } from './locate.js';
export { applyNodeOp, type EditResult } from './ops.js';
export { detectStyleContext, detectStrategy, detectBem, type StyleContext, type StyleStrategy } from './context.js';
export { applyStyle } from './styles.js';
export { scopeTargets, type ScopeTarget } from './scope.js';

import { STRUCTURE_KINDS, type EditOp, type SourceEntry, type StructureOp } from '@codeframe/core';
import { applyNodeOp, type EditResult } from './ops.js';
import { applyStyle } from './styles.js';
import { applyStructureOp } from './structure.js';
import type { StyleContext } from './context.js';

export { applyStructureOp } from './structure.js';

const isStructure = (op: EditOp): op is StructureOp => (STRUCTURE_KINDS as readonly string[]).includes(op.kind);

export function applyEdit(
  source: string,
  entry: SourceEntry,
  op: EditOp,
  ctx: StyleContext,
  fileBase: string,
  ref: SourceEntry | null = null,
): EditResult {
  if (isStructure(op)) return applyStructureOp(source, entry, op, ref, ctx, fileBase);
  return op.kind === 'setStyle' ? applyStyle(source, entry, op, ctx, fileBase) : applyNodeOp(source, entry, op);
}
