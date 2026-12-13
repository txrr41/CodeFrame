import MagicString from 'magic-string';
import type { EditFailure, EditOp, SourceEntry } from '@codeframe/core';
import { locate, describeNode, type AstNode, type Located } from './locate.js';

export type EditResult = { ok: true; text: string } | { ok: false; reason: EditFailure; detail: string | null };

const ATTRIBUTE = 6;
const DIRECTIVE = 7;
/**
 * Any token a class attribute can hold (Tailwind's `md:p-4`, `w-[10px]`, `content-['x']`): no whitespace,
 * `"`, `<`, `>` or backtick. `'` is checked against the attribute's quotes in `applyNodeOp`.
 */
const CLASS_RE = /^[^\s"<>`]+$/;

export const fail = (reason: EditFailure, detail: string | null = null): EditResult => ({ ok: false, reason, detail });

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

export function insertAttr(ms: MagicString, loc: Located, text: string): void {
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

export function removeAttr(ms: MagicString, loc: Located, p: AstNode): void {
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
  if (info.text.source === 'elements') return fail('unsupported', 'elements');
  const t = tagInfo(loc);
  const escaped = escapeText(text);
  if (t.selfClosing) {
    let from = t.openEnd - 2; // the "/"
    const floor = lastEnd(loc.node, t);
    while (from > floor && /\s/.test(source[from - 1])) from--;
    ms.overwrite(from, t.openEnd, `>${escaped}</${loc.node.tag}>`);
  } else if (t.closeStart === null) return fail('unsupported');
  else {
    const inner = source.slice(t.openEnd, t.closeStart);
    const lead = /^\s*/.exec(inner)![0].length;
    const trail = lead === inner.length ? 0 : /\s*$/.exec(inner)![0].length;
    if (lead === inner.length) ms.appendLeft(t.openEnd, escaped);
    else ms.overwrite(t.openEnd + lead, t.closeStart - trail, escaped);
  }
  return null;
}

const camel = (n: string) => n.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
/** Plain attribute names only: no directive (`v-`), argument (`:`) or modifier (`.`). */
const PROP_RE = /^[A-Za-z_][\w-]*$/;
/** `onClick`, `on-click` and DOM handler attributes such as `onclick`, `onkeydown`. */
const EVENT_RE =
  /^on(click|dblclick|auxclick|contextmenu|input|beforeinput|change|submit|reset|invalid|select|focus|focusin|focusout|blur|key\w*|mouse\w*|pointer\w*|touch\w*|drag\w*|drop|wheel|scroll|load|error|abort|resize|copy|cut|paste|animation\w*|transition\w*|toggle)$/i;

function isPropName(name: string): boolean {
  return PROP_RE.test(name) && !/^v-/i.test(name) && !/^on[A-Z]/.test(camel(name)) && !EVENT_RE.test(name);
}

function attrName(p: AstNode): string {
  return p.type === ATTRIBUTE ? (p.name ?? '') : (p.arg?.content ?? '');
}

function setProp(ms: MagicString, loc: Located, name: string, value: string | number | boolean | null): EditResult | null {
  if (!isPropName(name)) return fail('unsupported');
  const key = camel(name);
  const props = loc.node.props ?? [];
  const matches = props.filter(
    (p) =>
      (p.type === ATTRIBUTE && camel(p.name ?? '') === key) ||
      (p.type === DIRECTIVE && p.name === 'bind' && p.arg?.isStatic !== false && camel(p.arg?.content ?? '') === key),
  );
  if (matches.length > 1) return fail('unsupported');
  const controlled = props.some((p) => {
    if (p.type !== DIRECTIVE) return false;
    if (p.name === 'model') return camel(p.arg?.content ?? 'modelValue') === key;
    if (p.name === 'on') return /^update:/.test(p.arg?.content ?? '') && camel((p.arg?.content ?? '').slice(7)) === key;
    return false;
  });
  if (controlled) return fail('unsupported');
  const existing = matches[0];
  if (existing?.type === DIRECTIVE && !isLiteral(existing.exp?.content ?? '')) return fail('dynamic', existing.exp?.content ?? null);
  if (value === null) {
    if (existing) removeAttr(ms, loc, existing);
    return null;
  }
  const n = existing ? attrName(existing) : name;
  const text =
    typeof value === 'string' ? `${n}="${escapeAttr(value)}"` : typeof value === 'number' ? `:${n}="${value}"` : value ? n : `:${n}="false"`;
  if (existing) ms.overwrite(existing.loc.start.offset, existing.loc.end.offset, text);
  else insertAttr(ms, loc, text);
  return null;
}

type ClassAttr = { attr: AstNode; quoted: boolean; vs: number; ve: number; value: string };

function classAttr(loc: Located): ClassAttr | null {
  const attr = (loc.node.props ?? []).find((p) => p.type === ATTRIBUTE && p.name === 'class');
  if (!attr) return null;
  const raw = attr.loc.source;
  const q = raw.endsWith("'") ? "'" : raw.endsWith('"') ? '"' : null;
  if (!q) return { attr, quoted: false, vs: -1, ve: -1, value: attr.value?.content ?? '' };
  return { attr, quoted: true, vs: attr.loc.start.offset + raw.indexOf(q) + 1, ve: attr.loc.end.offset - 1, value: raw.slice(raw.indexOf(q) + 1, raw.length - 1) };
}

/** Removes every occurrence of `token`, together with the whitespace on one side. */
function dropToken(value: string, token: string): string {
  let next = value;
  for (;;) {
    const m = [...next.matchAll(/\S+/g)].find((x) => x[0] === token);
    if (!m) return next;
    let s = m.index!;
    let e = s + m[0].length;
    const after = /^\s*/.exec(next.slice(e))![0].length;
    if (after > 0) e += after;
    else s -= /\s*$/.exec(next.slice(0, s))![0].length;
    next = next.slice(0, s) + next.slice(e);
  }
}

/**
 * Removes the `remove` tokens and adds `add` in one patch of the class attribute. `add` takes the place
 * of the first removed token when there is one, otherwise it is appended. Formatting of the other tokens
 * is preserved.
 */
export function rewriteClasses(ms: MagicString, loc: Located, remove: string[], add: string | null): void {
  const c = classAttr(loc);
  if (!c) {
    if (add) insertAttr(ms, loc, `class="${add}"`);
    return;
  }
  const tokens = c.value.split(/\s+/).filter(Boolean);
  const present = remove.filter((t) => t !== add && tokens.includes(t));
  const addNeeded = add !== null && !tokens.includes(add);
  if (present.length === 0 && !addNeeded) return;
  if (!c.quoted) {
    const next = tokens.filter((t) => !present.includes(t));
    if (addNeeded) next.push(add!);
    if (next.length === 0) return removeAttr(ms, loc, c.attr);
    ms.overwrite(c.attr.loc.start.offset, c.attr.loc.end.offset, `class="${next.join(' ')}"`);
    return;
  }
  if (present.length === 0) {
    ms.appendLeft(c.ve, (tokens.length ? ' ' : '') + add!);
    return;
  }
  let next = c.value;
  if (addNeeded) {
    const m = [...next.matchAll(/\S+/g)].find((x) => present.includes(x[0]))!;
    next = next.slice(0, m.index!) + add! + next.slice(m.index! + m[0].length);
  }
  for (const t of present) next = dropToken(next, t);
  if (next.trim() === '') return removeAttr(ms, loc, c.attr);
  ms.overwrite(c.vs, c.ve, next);
}

function editClass(ms: MagicString, loc: Located, className: string, add: boolean): void {
  if (add) rewriteClasses(ms, loc, [], className);
  else rewriteClasses(ms, loc, [className], null);
}

export function applyNodeOp(source: string, entry: SourceEntry, op: Exclude<EditOp, { kind: 'setStyle' }>): EditResult {
  // Structure operations are implemented by later tasks.
  if (op.kind !== 'setText' && op.kind !== 'setProp' && op.kind !== 'addClass' && op.kind !== 'removeClass') return fail('unsupported');
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  if (op.kind === 'addClass' || op.kind === 'removeClass') {
    if (!CLASS_RE.test(op.className)) return fail('unsupported');
    const c = classAttr(loc);
    // A `'` would close a single-quoted attribute.
    if (op.className.includes("'") && c?.quoted && c.attr.loc.source.endsWith("'")) return fail('unsupported');
    // Only a token of the static class attribute can be removed (not Vuetify's, :class or fall-through ones).
    if (op.kind === 'removeClass' && !(c?.value ?? '').split(/\s+/).includes(op.className)) return fail('notFound');
  }
  const ms = new MagicString(source);
  let err: EditResult | null = null;
  if (op.kind === 'setText') err = setText(ms, loc, entry, op.text);
  else if (op.kind === 'setProp') err = setProp(ms, loc, op.name, op.value);
  else editClass(ms, loc, op.className, op.kind === 'addClass');
  return err ?? { ok: true, text: ms.toString() };
}
