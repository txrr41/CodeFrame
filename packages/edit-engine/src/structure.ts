import MagicString from 'magic-string';
import type { InsertNode, Placement, SourceEntry, StructureOp } from '@codeframe/core';
import { locate } from './locate.js';
import { fail, type EditResult } from './ops.js';
import type { StyleContext } from './context.js';
import { elementRange, hasDirective, ifChainProblem, indentUnit, nextSignificant, parentOf, reindent, templateAst } from './source-text.js';
import { addImport, hasImport, pascal, relativeSpecifier, removeImport, usesComponent, type TextEdit } from './imports.js';
import { escapeText, tagInfo } from './ops.js';
import type { Located } from './locate.js';

const ELEMENT = 1;
const COMPONENT = 1;

export function applyStructureOp(
  source: string,
  entry: SourceEntry,
  op: StructureOp,
  ref: SourceEntry | null,
  _ctx: StyleContext,
  _fileBase: string,
): EditResult {
  if (op.kind === 'removeImport') {
    const text = removeImport(source, op.name);
    return text === null ? fail('notFound') : { ok: true, text };
  }
  if (op.kind === 'move') return moveNode(source, entry, ref, op.position);
  if (op.kind === 'insert') return insertNode(source, entry, op.position, op.node);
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

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

type Target = { edit: TextEdit; /** where the new snippet starts, inside `edit.text` */ at: number };

/** Whether `position` next to `ref` would separate a `v-if` chain; null when it would not. */
function chainBreak(ref: Located, position: Placement): boolean {
  if (position === 'inside') return false;
  if (position === 'before') return hasDirective(ref.node, 'else', 'else-if');
  const kids = parentOf(ref.source, ref.node)?.children ?? [];
  const i = kids.findIndex((c) => c.loc.start.offset === ref.node.loc.start.offset);
  const next = i === -1 ? null : nextSignificant(kids, i);
  return next !== null && next.type === ELEMENT && hasDirective(next, 'else', 'else-if');
}

/** The edit that puts `snippet` (a single element, first line unindented) at `position` of `ref`. */
function place(ref: Located, position: Placement, snippet: (indent: string) => string): Target | { fail: EditResult } {
  const { source, eol, indent, node } = ref;
  const { start, end, full } = elementRange(ref);
  if (position === 'before') {
    if (!full) return { edit: { from: start, to: start, text: snippet(indent) + ' ' }, at: 0 };
    return { edit: { from: full.start, to: full.start, text: indent + snippet(indent) + eol }, at: indent.length };
  }
  if (position === 'after') {
    if (!full) return { edit: { from: end, to: end, text: ' ' + snippet(indent) }, at: 1 };
    const lead = source[full.end - 1] === '\n' ? '' : eol;
    return { edit: { from: full.end, to: full.end, text: lead + indent + snippet(indent) + eol }, at: lead.length + indent.length };
  }
  if (VOID.has(node.tag ?? '') || node.tagType === COMPONENT) return { fail: fail('unsupported', 'container') };
  const inner = indent + indentUnit(source);
  const t = tagInfo(ref);
  const body = snippet(inner);
  if (t.closeStart === null) {
    if (!t.selfClosing) return { fail: fail('unsupported') };
    let from = t.openEnd - 2;
    while (/\s/.test(source[from - 1])) from--;
    const head = `>${eol}${inner}`;
    return { edit: { from, to: t.openEnd, text: `${head}${body}${eol}${indent}</${node.tag}>` }, at: head.length };
  }
  const lineStart = source.lastIndexOf('\n', t.closeStart - 1) + 1;
  if (/^[ \t]*$/.test(source.slice(lineStart, t.closeStart)))
    return { edit: { from: lineStart, to: lineStart, text: inner + body + eol }, at: inner.length };
  const head = eol + inner;
  return { edit: { from: t.closeStart, to: t.closeStart, text: head + body + eol + indent }, at: head.length };
}

/** Applies `edits` (disjoint, in original coordinates); returns the text and where `mark` ends up. */
function applyEdits(source: string, edits: TextEdit[], mark: TextEdit, at: number): { text: string; select: number } {
  let shift = 0;
  for (const e of edits) if (e !== mark && e.from < mark.from) shift += e.text.length - (e.to - e.from);
  let text = source;
  for (const e of [...edits].sort((a, b) => b.from - a.from || b.to - a.to)) text = text.slice(0, e.from) + e.text + text.slice(e.to);
  return { text, select: mark.from + shift + at };
}

function moveNode(source: string, entry: SourceEntry, ref: SourceEntry | null, position: Placement): EditResult {
  if (ref === null) return fail('notFound');
  if (ref.file !== entry.file) return fail('unsupported', 'crossFile');
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  const rloc = locate(source, ref);
  if ('fail' in rloc) return fail(rloc.fail);
  const { start, end, full } = elementRange(loc);
  if (rloc.node.loc.start.offset >= start && rloc.node.loc.end.offset <= end) return fail('unsupported', 'self');
  if (ifChainProblem(loc) || chainBreak(rloc, position)) return fail('unsupported', 'ifChain');
  const moved = source.slice(start, end);
  const target = place(rloc, position, (indent) => reindent(moved, loc.indent, indent));
  if ('fail' in target) return target.fail;
  const remove: TextEdit = full ? { from: full.start, to: full.end, text: '' } : { from: start, to: end, text: '' };
  const r = applyEdits(source, [remove, target.edit], target.edit, target.at);
  return { ok: true, ...r };
}

function insertNode(source: string, entry: SourceEntry, position: Placement, node: InsertNode): EditResult {
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  if (chainBreak(loc, position)) return fail('unsupported', 'ifChain');
  let snippet: string;
  if (node.type === 'component') snippet = `<${node.name} />`;
  else {
    const attr = node.tag === 'a' ? ' href="#"' : node.tag === 'button' ? ' type="button"' : '';
    snippet = `<${node.tag}${attr}>${node.text === null ? '' : escapeText(node.text)}</${node.tag}>`;
  }
  const target = place(loc, position, () => snippet);
  if ('fail' in target) return target.fail;
  const edits = [target.edit];
  if (node.type === 'component' && node.file !== null) {
    const imp = addImport(source, node.name, relativeSpecifier(entry.file, node.file), loc.eol);
    if (imp === 'nameTaken' || imp === 'noScriptSetup') return fail('unsupported', imp);
    if (imp) edits.push(imp);
  }
  return { ok: true, ...applyEdits(source, edits, target.edit, target.at) };
}
