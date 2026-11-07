import MagicString from 'magic-string';
import type { EditFailure, EditOp, SourceEntry } from '@codeframe/core';
import { locate, describeNode, type AstNode, type Located } from './locate.js';

export type EditResult = { ok: true; text: string } | { ok: false; reason: EditFailure; detail: string | null };

const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const CLASS_RE = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;

const fail = (reason: EditFailure, detail: string | null = null): EditResult => ({ ok: false, reason, detail });

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\{\{/g, "{{ '{{' }}");
}

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

type Tag = { nameEnd: number; openEnd: number; selfClosing: boolean; closeStart: number | null };

function tagInfo(loc: Located): Tag {
  const { node, source } = loc;
  const start = node.loc.start.offset;
  const props = node.props ?? [];
  const nameEnd = start + 1 + (node.tag ?? '').length;
  const scanFrom = props.length ? props[props.length - 1].loc.end.offset : nameEnd;
  const gt = source.indexOf('>', scanFrom);
  const selfClosing = source[gt - 1] === '/';
  const closeStart = selfClosing ? null : source.lastIndexOf('</', node.loc.end.offset);
  const hasClose = closeStart !== null && closeStart >= gt;
  return { nameEnd, openEnd: gt + 1, selfClosing, closeStart: hasClose ? closeStart : null };
}

const lastEnd = (node: AstNode, t: Tag) => (node.props?.length ? node.props[node.props.length - 1].loc.end.offset : t.nameEnd);

function insertAttr(ms: MagicString, loc: Located, text: string): void {
  const { node, source, eol } = loc;
  const t = tagInfo(loc);
  const props = node.props ?? [];
  const ownLine = (p: AstNode) => {
    const ls = source.lastIndexOf('\n', p.loc.start.offset - 1) + 1;
    return /^[ \t]*$/.test(source.slice(ls, p.loc.start.offset));
  };
  if (props.length > 0 && props.every(ownLine)) {
    const p = props[props.length - 1];
    const ls = source.lastIndexOf('\n', p.loc.start.offset - 1) + 1;
    ms.appendLeft(p.loc.end.offset, eol + source.slice(ls, p.loc.start.offset) + text);
  } else ms.appendLeft(lastEnd(node, t), ' ' + text);
}

function removeAttr(ms: MagicString, loc: Located, p: AstNode): void {
  const props = loc.node.props ?? [];
  const i = props.indexOf(p);
  const from = i > 0 ? props[i - 1].loc.end.offset : tagInfo(loc).nameEnd;
  ms.remove(from, p.loc.end.offset);
}

function isLiteral(exp: string): boolean {
  const e = exp.trim();
  return /^-?\d+(\.\d+)?$/.test(e) || e === 'true' || e === 'false' || /^'[^']*'$/.test(e) || /^"[^"]*"$/.test(e);
}

function setText(ms: MagicString, loc: Located, entry: SourceEntry, text: string): EditResult | null {
  const { source } = loc;
  const info = describeNode(source, entry)!;
  if (info.text.source === 'interpolation') return fail('dynamic', info.text.expression);
  if (info.text.source === 'mixed') return fail('unsupported');
  const t = tagInfo(loc);
  const escaped = escapeText(text);
  if (t.selfClosing) {
    let from = t.openEnd - 2; // the "/"
    const floor = lastEnd(loc.node, t);
    while (from > floor && /\s/.test(source[from - 1])) from--;
    ms.overwrite(from, t.openEnd, `>${escaped}</${loc.node.tag}>`);
  } else if (t.closeStart === null) return fail('unsupported');
  else if (t.closeStart === t.openEnd) ms.appendLeft(t.openEnd, escaped);
  else ms.overwrite(t.openEnd, t.closeStart, escaped);
  return null;
}

function findAttr(node: AstNode, name: string): AstNode | undefined {
  return (node.props ?? []).find(
    (p) =>
      (p.type === ATTRIBUTE && p.name === name) ||
      (p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content === name && p.arg.isStatic !== false),
  );
}

function setProp(ms: MagicString, loc: Located, name: string, value: string | number | boolean | null): EditResult | null {
  const existing = findAttr(loc.node, name);
  if (existing?.type === DIRECTIVE && !isLiteral(existing.exp?.content ?? '')) return fail('dynamic', existing.exp?.content ?? null);
  if (value === null) {
    if (existing) removeAttr(ms, loc, existing);
    return null;
  }
  const text =
    typeof value === 'string' ? `${name}="${escapeAttr(value)}"` : typeof value === 'number' ? `:${name}="${value}"` : value ? name : `:${name}="false"`;
  if (existing) ms.overwrite(existing.loc.start.offset, existing.loc.end.offset, text);
  else insertAttr(ms, loc, text);
  return null;
}

function editClass(ms: MagicString, loc: Located, className: string, add: boolean): void {
  const attr = (loc.node.props ?? []).find((p) => p.type === ATTRIBUTE && p.name === 'class');
  if (!attr) {
    if (add) insertAttr(ms, loc, `class="${className}"`);
    return;
  }
  const tokens = (attr.value?.content ?? '').split(/\s+/).filter(Boolean);
  const has = tokens.includes(className);
  if (add ? has : !has) return;
  const next = add ? [...tokens, className] : tokens.filter((c) => c !== className);
  if (next.length === 0) return removeAttr(ms, loc, attr);
  const q = attr.loc.source.endsWith("'") ? "'" : '"';
  ms.overwrite(attr.loc.start.offset, attr.loc.end.offset, `class=${q}${next.join(' ')}${q}`);
}

export function applyNodeOp(source: string, entry: SourceEntry, op: Exclude<EditOp, { kind: 'setStyle' }>): EditResult {
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  if ((op.kind === 'addClass' || op.kind === 'removeClass') && !CLASS_RE.test(op.className)) return fail('unsupported');
  const ms = new MagicString(source);
  let err: EditResult | null = null;
  if (op.kind === 'setText') err = setText(ms, loc, entry, op.text);
  else if (op.kind === 'setProp') err = setProp(ms, loc, op.name, op.value);
  else editClass(ms, loc, op.className, op.kind === 'addClass');
  return err ?? { ok: true, text: ms.toString() };
}
