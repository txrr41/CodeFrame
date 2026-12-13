import { parse } from '@vue/compiler-sfc';
import type { AstNode, Located } from './locate.js';

const ELEMENT = 1;
const TEXT = 2;
const COMMENT = 3;
const DIRECTIVE = 7;

/** The template AST of `source`, or null when it cannot be parsed. */
export function templateAst(source: string): AstNode | null {
  try {
    const { descriptor, errors } = parse(source);
    if (errors.length > 0 || !descriptor.template?.ast) return null;
    return descriptor.template.ast as unknown as AstNode;
  } catch {
    return null;
  }
}

/** The parent of `node` (the template root when it is a top-level element), or null when it is not found. */
export function parentOf(source: string, node: AstNode): AstNode | null {
  const walk = (n: AstNode): AstNode | null => {
    for (const c of n.children ?? []) {
      if (c === node || (c.loc.start.offset === node.loc.start.offset && c.type === ELEMENT && c.tag === node.tag)) return n;
      if (c.loc.start.offset <= node.loc.start.offset && node.loc.end.offset <= c.loc.end.offset) {
        const r = walk(c);
        if (r) return r;
      }
    }
    return null;
  };
  const root = templateAst(source);
  return root ? walk(root) : null;
}

export function elementRange(loc: Located): { start: number; end: number; full: { start: number; end: number } | null } {
  const { node, source } = loc;
  const start = node.loc.start.offset;
  const end = node.loc.end.offset;
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  let nl = source.indexOf('\n', end);
  if (nl === -1) nl = source.length;
  const blankBefore = /^[ \t]*$/.test(source.slice(lineStart, start));
  const blankAfter = /^[ \t\r]*$/.test(source.slice(end, nl));
  const full = blankBefore && blankAfter ? { start: lineStart, end: Math.min(nl + 1, source.length) } : null;
  return { start, end, full };
}

export function indentUnit(source: string): string {
  const m = /<template[^>]*>([\s\S]*)<\/template>/.exec(source);
  const lines = (m ? m[1] : source).split('\n').slice(1);
  if (lines.some((l) => l.startsWith('\t'))) return '\t';
  let min = 0;
  for (const l of lines) {
    const n = /^ */.exec(l)![0].length;
    if (n > 0 && l.trim() !== '' && (min === 0 || n < min)) min = n;
  }
  return min > 0 ? ' '.repeat(min) : '  ';
}

export function reindent(text: string, from: string, to: string): string {
  return text
    .split('\n')
    .map((l, i) => (i > 0 && l.startsWith(from) ? to + l.slice(from.length) : l))
    .join('\n');
}

export const hasDirective = (n: AstNode, ...names: string[]) => (n.props ?? []).some((p) => p.type === DIRECTIVE && names.includes(p.name ?? ''));

/**
 * Whether the next significant sibling of `node` is a `v-else` / `v-else-if` element;
 * null when `node` is not found among its parent's children.
 */
export function elseFollows(source: string, node: AstNode): boolean | null {
  const kids = parentOf(source, node)?.children ?? [];
  const i = kids.findIndex((c) => c.loc.start.offset === node.loc.start.offset);
  if (i === -1) return null;
  const next = nextSignificant(kids, i);
  return next !== null && next.type === ELEMENT && hasDirective(next, 'else', 'else-if');
}

/** True when the node belongs to a `v-if` / `v-else-if` / `v-else` chain. */
export function ifChainProblem(loc: Located): boolean {
  const { node, source } = loc;
  if (hasDirective(node, 'else', 'else-if')) return true;
  if (!hasDirective(node, 'if', 'else-if')) return false;
  return elseFollows(source, node) !== false;
}

/** The first sibling after `kids[i]` that is not a comment or blank text. */
export function nextSignificant(kids: AstNode[], i: number): AstNode | null {
  for (let j = i + 1; j < kids.length; j++) {
    const c = kids[j];
    if (c.type === COMMENT || (c.type === TEXT && String(c.content ?? '').trim() === '')) continue;
    return c;
  }
  return null;
}
