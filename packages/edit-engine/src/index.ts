export { locate, describeNode, type Located, type ElementNode } from './locate.js';
export { applyNodeOp, type EditResult } from './ops.js';
export { detectStyleContext, detectStrategy, detectBem, type StyleContext, type StyleStrategy } from './context.js';
export { applyStyle } from './styles.js';
export { scopeTargets, type ScopeTarget } from './scope.js';

import type { EditOp, SourceEntry } from '@codeframe/core';
import { applyNodeOp, type EditResult } from './ops.js';
import { applyStyle } from './styles.js';
import type { StyleContext } from './context.js';

export function applyEdit(source: string, entry: SourceEntry, op: EditOp, ctx: StyleContext, fileBase: string): EditResult {
  return op.kind === 'setStyle' ? applyStyle(source, entry, op, ctx, fileBase) : applyNodeOp(source, entry, op);
}
