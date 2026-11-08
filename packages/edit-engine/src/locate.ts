import { parse } from '@vue/compiler-sfc';
import type { NodeInfo, SourceEntry } from '@codeframe/core';

// Subset of the Vue template AST we rely on (NodeTypes: TEXT = 2, ELEMENT = 1, INTERPOLATION = 5,
// ATTRIBUTE = 6, DIRECTIVE = 7; ElementTypes.COMPONENT = 1). Offsets are absolute in the file.
export interface AstNode {
  type: number;
  tag?: string;
  tagType?: number;
  name?: string;
  rawName?: string;
  value?: { content: string };
  arg?: { content: string; isStatic?: boolean };
  exp?: { content: string };
  content?: string | { content: string };
  props?: AstNode[];
  children?: AstNode[];
  loc: { start: { offset: number }; end: { offset: number }; source: string };
}
export type ElementNode = AstNode;

export type Located = { node: ElementNode; source: string; eol: '\n' | '\r\n'; indent: string };

const ELEMENT = 1;
const TEXT = 2;
const COMMENT = 3;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const COMPONENT = 1;

function offsetOf(source: string, line: number, column: number): number {
  let offset = 0;
  for (let l = 1; l < line; l++) {
    const nl = source.indexOf('\n', offset);
    if (nl === -1) return -1;
    offset = nl + 1;
  }
  return offset + column - 1;
}

function findAt(node: AstNode, offset: number): AstNode | null {
  if (node.type === ELEMENT && node.loc.start.offset === offset) return node;
  for (const c of node.children ?? []) {
    if (c.loc.start.offset <= offset && offset < c.loc.end.offset) return findAt(c, offset);
  }
  return null;
}

export function locate(source: string, entry: SourceEntry): Located | { fail: 'stale' | 'notFound' } {
  let ast: AstNode | undefined;
  try {
    const { descriptor, errors } = parse(source, { filename: entry.file });
    if (errors.length > 0) return { fail: 'notFound' };
    const t = descriptor.template;
    if (!t || !t.ast || (t.lang && t.lang !== 'html')) return { fail: 'notFound' };
    ast = t.ast as unknown as AstNode;
  } catch {
    return { fail: 'notFound' };
  }
  const offset = offsetOf(source, entry.line, entry.column);
  if (offset < 0) return { fail: 'stale' };
  const node = findAt(ast, offset);
  if (!node || node.tag !== entry.tag) return { fail: 'stale' };
  const lineStart = source.lastIndexOf('\n', offset - 1) + 1;
  const indent = /^[ \t]*/.exec(source.slice(lineStart, offset))![0];
  const eol = source.includes('\r\n') && source.indexOf('\r\n') <= source.indexOf('\n') + 0 ? '\r\n' : '\n';
  return { node, source, eol, indent };
}

export function describeNode(source: string, entry: SourceEntry): NodeInfo | null {
  const loc = locate(source, entry);
  if ('fail' in loc) return null;
  const { node } = loc;
  const children = node.children ?? [];
  const texts = children.filter((c) => c.type === TEXT);
  const interps = children.filter((c) => c.type === INTERPOLATION);
  // Elements, <slot> and comments are never overwritten by a text edit.
  const others = children.filter((c) => c.type === ELEMENT || c.type === COMMENT);
  const blank = (c: AstNode) => c.type === TEXT && String(c.content ?? '').trim() === '';
  let text: NodeInfo['text'];
  if (children.length === 0) text = { source: 'none', value: null, expression: null };
  else if (others.length > 0) {
    const onlyOthers = interps.length === 0 && texts.every(blank);
    text = { source: onlyOthers ? 'elements' : 'mixed', value: null, expression: null };
  } else if (interps.length === 0 && texts.length === 0) text = { source: 'none', value: null, expression: null };
  else if (interps.length === 0 && children.every((c) => c.type === TEXT)) {
    text = { source: 'static', value: texts.map((t) => (t.content as string) ?? '').join(''), expression: null };
  } else if (children.every((c) => c.type === TEXT || c.type === INTERPOLATION) && texts.every((t) => String(t.content ?? '').trim() === '') && interps.length === 1) {
    const c = interps[0].content;
    text = { source: 'interpolation', value: null, expression: (typeof c === 'string' ? c : (c?.content ?? '')).trim() };
  } else text = { source: 'mixed', value: null, expression: null };

  const attrs: NodeInfo['attrs'] = [];
  let staticClasses: string[] = [];
  let dynamicClass = false;
  let dynamicStyle = false;
  for (const p of node.props ?? []) {
    if (p.type === ATTRIBUTE && p.name) {
      if (p.name === 'class') staticClasses = (p.value?.content ?? '').split(/\s+/).filter(Boolean);
      else if (p.name === 'style') continue;
      else attrs.push({ name: p.name, value: p.value ? p.value.content : null, bound: false });
    } else if (p.type === DIRECTIVE && p.name === 'bind' && p.arg?.isStatic !== false && p.arg) {
      if (p.arg.content === 'class') dynamicClass = true;
      else if (p.arg.content === 'style') dynamicStyle = true;
      else attrs.push({ name: p.arg.content, value: p.exp?.content ?? null, bound: true });
    }
  }
  return {
    tag: entry.tag,
    isComponent: node.tagType === COMPONENT,
    text,
    attrs,
    staticClasses,
    dynamicClass,
    dynamicStyle,
    inFor: entry.inFor,
    inIf: entry.inIf,
    inSlot: entry.inSlot,
  };
}
