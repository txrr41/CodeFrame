import MagicString from 'magic-string';
import type { SourceEntry, StructureOp } from '@codeframe/core';
import { locate } from './locate.js';
import { fail, type EditResult } from './ops.js';
import type { StyleContext } from './context.js';
import { elementRange, ifChainProblem, parentOf, templateAst } from './source-text.js';
import { hasImport, removeImport, usesComponent } from './imports.js';

const ELEMENT = 1;
const COMPONENT = 1;
const pascal = (s: string) => s.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());

export function applyStructureOp(
  source: string,
  entry: SourceEntry,
  op: StructureOp,
  _ref: SourceEntry | null,
  _ctx: StyleContext,
  _fileBase: string,
): EditResult {
  if (op.kind === 'removeImport') {
    const text = removeImport(source, op.name);
    return text === null ? fail('notFound') : { ok: true, text };
  }
  if (op.kind !== 'delete' && op.kind !== 'duplicate') return fail('unsupported');
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  if (ifChainProblem(loc)) return fail('unsupported', 'ifChain');
  const { start, end, full } = elementRange(loc);
  const ms = new MagicString(source);
  if (op.kind === 'duplicate') {
    const copy = source.slice(start, end);
    const sep = full ? loc.eol + loc.indent : ' ';
    ms.appendLeft(end, sep + copy);
    return { ok: true, text: ms.toString(), select: end + sep.length };
  }
  ms.remove(full ? full.start : start, full ? full.end : end);
  const text = ms.toString();
  const parent = parentOf(source, loc.node);
  const result: EditResult = { ok: true, text };
  if (parent && parent.type === ELEMENT) result.select = parent.loc.start.offset;
  if (loc.node.tagType === COMPONENT && loc.node.tag) {
    const name = hasImport(text, loc.node.tag) ? loc.node.tag : pascal(loc.node.tag);
    const ast = templateAst(text);
    if (ast && hasImport(text, name) && !usesComponent(ast, name)) result.unusedImport = name;
  }
  return result;
}
