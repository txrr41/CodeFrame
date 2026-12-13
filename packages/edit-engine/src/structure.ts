import MagicString from 'magic-string';
import { parse } from '@vue/compiler-sfc';
import type { InsertNode, Placement, SourceEntry, StructureOp, StyleProp, WrapLayout } from '@codeframe/core';
import { locate, type AstNode, type Located } from './locate.js';
import { escapeText, fail, tagInfo, type EditResult } from './ops.js';
import type { StyleContext } from './context.js';
import { applyStyle } from './styles.js';
import { elementRange, elseFollows, hasDirective, ifChainProblem, indentUnit, parentOf, reindent, templateAst } from './source-text.js';
import { addImport, hasImport, pascal, removeImport, usesName, type TextEdit } from './imports.js';

const ELEMENT = 1;
const COMPONENT = 1;

export function applyStructureOp(
  source: string,
  entry: SourceEntry,
  op: StructureOp,
  ref: SourceEntry | null,
  ctx: StyleContext,
  fileBase: string,
): EditResult {
  if (op.kind === 'removeImport') {
    // The import of a component the template still uses must stay (it may have come back with an undo).
    const ast = templateAst(source);
    if (usesName(source, ast, op.name)) return fail('unsupported', 'inUse');
    const text = removeImport(source, op.name);
    return text === null ? fail('notFound') : { ok: true, text };
  }
  if (op.kind === 'move') return moveNode(source, entry, ref, op.position);
  if (op.kind === 'insert') return insertNode(source, entry, op.position, op.node);
  if (op.kind === 'wrap') return wrapNode(source, entry, op.layout, ctx, fileBase);
  if (op.kind === 'unwrap') return unwrapNode(source, entry);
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
    if (ast && hasImport(text, name) && !usesName(text, ast, name)) result.unusedImport = name;
  }
  return result;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

type Target = { edit: TextEdit; /** where the new snippet starts, inside `edit.text` */ at: number };

/** Whether `position` next to `ref` would separate a `v-if` chain, or `ref` cannot be placed in its parent. */
function chainBreak(ref: Located, position: Placement): boolean {
  if (position === 'inside') return false;
  if (position === 'before') return hasDirective(ref.node, 'else', 'else-if');
  return elseFollows(ref.source, ref.node) !== false;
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
    if (!t.selfClosing) return { fail: fail('unsupported', 'container') };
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

/**
 * The nearest ancestor (from `n` up, `n` included) that gives its children a condition or variables:
 * a `<template>` wrapper, or an element with `v-for` / `v-slot`. Its offset, or -1 at the top level.
 * A move must not carry an element into or out of one, or it would change when it renders or what it can use.
 */
function scopeOf(source: string, n: AstNode | null): number {
  while (n) {
    const up = parentOf(source, n);
    if (up === null) return -1;
    if (n.type === ELEMENT && (n.tag === 'template' || hasDirective(n, 'for', 'slot'))) return n.loc.start.offset;
    n = up;
  }
  return -1;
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
  const destination = position === 'inside' ? rloc.node : parentOf(source, rloc.node);
  if (scopeOf(source, parentOf(source, loc.node)) !== scopeOf(source, destination)) return fail('unsupported', 'scope');
  const moved = source.slice(start, end);
  const target = place(rloc, position, (indent) => reindent(moved, loc.indent, indent));
  if ('fail' in target) return target.fail;
  const remove: TextEdit = full ? { from: full.start, to: full.end, text: '' } : { from: start, to: end, text: '' };
  const r = applyEdits(source, [remove, target.edit], target.edit, target.at);
  return { ok: true, ...r };
}

function insertNode(source: string, entry: SourceEntry, position: Placement, node: InsertNode): EditResult {
  // A component cannot be used inside its own template (it would render itself forever).
  if (node.type === 'component' && node.file !== null && node.file === entry.file) return fail('unsupported', 'selfComponent');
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
    const imp = addImport(source, node.name, entry.file, node.file, loc.eol);
    if (imp === 'nameTaken' || imp === 'noScriptSetup') return fail('unsupported', imp);
    if (imp) edits.push(imp);
  }
  return { ok: true, ...applyEdits(source, edits, target.edit, target.at) };
}

/** Offset of the `<template>` block's tag in an SFC, or null. */
const templateStart = (text: string): number | null => {
  try {
    return parse(text).descriptor.template?.loc.start.offset ?? null;
  } catch {
    return null;
  }
};

const lineAndColumn = (text: string, offset: number) => {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  return { line: text.slice(0, lineStart).split('\n').length, column: offset - lineStart + 1 };
};

function wrapNode(source: string, entry: SourceEntry, layout: WrapLayout, ctx: StyleContext, fileBase: string): EditResult {
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  if (ifChainProblem(loc)) return fail('unsupported', 'ifChain');
  const { start, end, full } = elementRange(loc);
  const { indent, eol } = loc;
  let text: string;
  let at: number;
  if (full) {
    const unit = indentUnit(source);
    const inner = reindent(source.slice(start, end), indent, indent + unit);
    text = source.slice(0, full.start) + `${indent}<div>${eol}${indent}${unit}${inner}${eol}${indent}</div>` + source.slice(end);
    at = full.start + indent.length;
  } else {
    text = source.slice(0, start) + '<div>' + source.slice(start, end) + '</div>' + source.slice(end);
    at = start;
  }
  const styles: Array<[StyleProp, string]> =
    layout === 'grid' ? [['display', 'grid']] : [['display', 'flex'], ['flex-direction', layout === 'flex-row' ? 'row' : 'column']];
  for (const [property, value] of styles) {
    const div: SourceEntry = { id: entry.id, file: entry.file, ...lineAndColumn(text, at), tag: 'div', kind: 'element', inFor: false, inIf: false, inSlot: false };
    const r = applyStyle(text, div, { kind: 'setStyle', id: entry.id, property, value, state: null }, ctx, fileBase);
    if (!r.ok) return r;
    // A style block above the template moves the div: the text before it inside the template is unchanged.
    const before = templateStart(text);
    const after = templateStart(r.text);
    if (before !== null && after !== null) at += after - before;
    text = r.text;
  }
  return { ok: true, text, select: at };
}

const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const TEXT = 2;

/** True when the element carries anything that unwrapping would drop: every directive but a bound `class` / `style`, every attribute but `class` / `style`. */
function hasBehaviour(node: AstNode): boolean {
  return (node.props ?? []).some((p) => {
    if (p.type === ATTRIBUTE) return p.name !== 'class' && p.name !== 'style';
    if (p.type !== DIRECTIVE) return true;
    return !(p.name === 'bind' && p.arg?.isStatic !== false && (p.arg?.content === 'class' || p.arg?.content === 'style'));
  });
}

/** Removes the lines holding `positions` that are blank in `text` (never the last line); `select` follows. */
function dropBlankLines(text: string, positions: number[], select: number | null): { text: string; select: number | null } {
  const lines = new Map<number, number>();
  for (const pos of positions) {
    const from = text.lastIndexOf('\n', pos - 1) + 1;
    const to = text.indexOf('\n', pos);
    if (to !== -1 && /^[ \t\r]*$/.test(text.slice(from, to))) lines.set(from, to + 1);
  }
  for (const [from, to] of [...lines].sort((a, b) => b[0] - a[0])) {
    text = text.slice(0, from) + text.slice(to);
    if (select !== null && select >= to) select -= to - from;
  }
  return { text, select };
}

function unwrapNode(source: string, entry: SourceEntry): EditResult {
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  const { node, indent } = loc;
  if (node.tagType === COMPONENT) return fail('unsupported', 'component');
  if (hasBehaviour(node)) return fail('unsupported', 'directive');
  const t = tagInfo(loc);
  if (t.closeStart === null) return fail('unsupported', 'container');
  if (!(node.children ?? []).some((c) => !(c.type === TEXT && String(c.content ?? '').trim() === ''))) return fail('unsupported', 'empty');
  const { start, end, full } = elementRange(loc);
  const child = (node.children ?? []).find((c) => c.type === ELEMENT) ?? null;
  const parent = parentOf(source, node);
  const fallback = parent && parent.type === ELEMENT ? parent.loc.start.offset : undefined;
  const result = (text: string, childAt: number | null): EditResult => {
    const r: EditResult = { ok: true, text };
    const select = childAt ?? fallback;
    if (select !== undefined) r.select = select;
    return r;
  };

  const openLineEnd = source.indexOf('\n', t.openEnd);
  const closeLineStart = source.lastIndexOf('\n', t.closeStart - 1) + 1;
  const ownLines =
    full !== null &&
    openLineEnd !== -1 &&
    openLineEnd < closeLineStart &&
    /^[ \t\r]*$/.test(source.slice(t.openEnd, openLineEnd)) &&
    /^[ \t]*$/.test(source.slice(closeLineStart, t.closeStart));
  if (full && ownLines) {
    const bodyStart = openLineEnd + 1;
    const body = source.slice(bodyStart, closeLineStart);
    const first = /^([ \t]*)\S/m.exec(body);
    const from = first ? first[1] : indent;
    const shift = (text: string) => reindent('\n' + text, from, indent).slice(1);
    const text = source.slice(0, full.start) + shift(body) + source.slice(full.end);
    return result(text, child ? full.start + shift(source.slice(bodyStart, child.loc.start.offset)).length : null);
  }
  const inner = source.slice(t.openEnd, t.closeStart);
  const joined = source.slice(0, start) + inner + source.slice(end);
  const cleaned = dropBlankLines(joined, [start, start + inner.length], child ? child.loc.start.offset - (t.openEnd - start) : null);
  return result(cleaned.text, cleaned.select);
}
