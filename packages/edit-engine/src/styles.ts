import MagicString from 'magic-string';
import { parse, type SFCStyleBlock } from '@vue/compiler-sfc';
import type { EditOp, PseudoState, SourceEntry, StyleProp } from '@codeframe/core';
import { locate, type AstNode, type Located } from './locate.js';
import { fail, insertAttr, removeAttr, rewriteClasses, type EditResult } from './ops.js';
import type { StyleContext } from './context.js';

type StyleOp = Extract<EditOp, { kind: 'setStyle' }>;

const ELEMENT = 1;
const ATTRIBUTE = 6;
const DEFAULT_INDENT = '  ';

// ---------------------------------------------------------------------------------------------
// Utilities (Vuetify / Tailwind spacing classes)

const SPACING = /^(margin|padding)-(top|right|bottom|left)$/;

function spacingAbbr(property: StyleProp): string | null {
  const m = SPACING.exec(property);
  return m ? m[1][0] + m[2][0] : null;
}

/** The utility class for `value`, or null when the value does not fit the scale. */
function utilityClass(strategy: 'vuetify' | 'tailwind', abbr: string, value: string, state: PseudoState | null): string | null {
  const m = /^(-?\d+)(px)?$/.exec(value.trim());
  if (!m || (m[2] === undefined && m[1] !== '0' && m[1] !== '-0')) return null;
  const px = Number(m[1]);
  if (px % 4 !== 0) return null;
  const n = Math.abs(px / 4);
  const negative = px < 0;
  if (negative && abbr[0] !== 'm') return null;
  if (strategy === 'vuetify') {
    if (state || n > 16) return null;
    return `${abbr}-${negative ? 'n' : ''}${n}`;
  }
  return `${state ? state + ':' : ''}${negative ? '-' : ''}${abbr}-${n}`;
}

function utilityMatcher(strategy: 'vuetify' | 'tailwind', abbr: string, state: PseudoState | null): RegExp {
  if (strategy === 'vuetify') return new RegExp(`^${abbr}-(n?\\d+|auto)$`);
  const prefix = state ? `${state}:` : '';
  return new RegExp(`^${prefix}-?${abbr}-(\\d+(\\.\\d+)?|px|auto|\\[[^\\]]+\\])$`);
}

// ---------------------------------------------------------------------------------------------
// Template helpers

function staticClasses(node: AstNode): string[] {
  const attr = (node.props ?? []).find((p) => p.type === ATTRIBUTE && p.name === 'class');
  return (attr?.value?.content ?? '').split(/\s+/).filter(Boolean);
}

function walk(node: AstNode, visit: (n: AstNode) => void): void {
  if (node.type === ELEMENT) visit(node);
  for (const c of node.children ?? []) walk(c, visit);
}

const kebab = (s: string) =>
  s
    .replace(/\.vue$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Sfc = { templateAst: AstNode; styles: SFCStyleBlock[] };

function parseSfc(source: string, file: string): Sfc | null {
  try {
    const { descriptor } = parse(source, { filename: file, ignoreEmpty: false });
    const ast = descriptor.template?.ast as unknown as AstNode | undefined;
    return ast ? { templateAst: ast, styles: descriptor.styles } : null;
  } catch {
    return null;
  }
}

/** Candidate bases for the generated class of `node`: BEM (`<root>__<tag>`) and file (`<file>-<tag>`). */
function generatedBases(sfc: Sfc, node: AstNode, ctx: StyleContext, fileBase: string): { preferred: string; all: string[] } {
  const tag = kebab(node.tag ?? 'el') || 'el';
  let file = `${kebab(fileBase) || 'c'}-${tag}`;
  if (/^[0-9]/.test(file)) file = `c-${file}`;
  const root = (sfc.templateAst.children ?? []).find((c) => c.type === ELEMENT);
  const rootClass = root && root !== node ? staticClasses(root)[0] : undefined;
  const bem = ctx.bem && rootClass ? `${rootClass}__${tag}` : null;
  return { preferred: bem ?? file, all: bem ? [bem, file] : [file] };
}

function findGenerated(node: AstNode, bases: string[]): string | null {
  const re = new RegExp(`^(${bases.map(escapeRe).join('|')})(-\\d+)?$`);
  return staticClasses(node).find((c) => re.test(c)) ?? null;
}

function newGeneratedName(source: string, sfc: Sfc, node: AstNode, base: string): string {
  const used = new Set<string>();
  walk(sfc.templateAst, (n) => {
    if (n !== node) for (const c of staticClasses(n)) used.add(c);
  });
  for (const s of sfc.styles) {
    for (const m of source.slice(s.loc.start.offset, s.loc.end.offset).matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) used.add(m[1]);
  }
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

// ---------------------------------------------------------------------------------------------
// A small CSS scanner: top-level rules of a style block and the declarations of one rule.

type Rule = { selector: string; start: number; open: number; close: number };
type Decl = { prop: string; start: number; valueStart: number; valueEnd: number; end: number; semi: boolean };

/** Skips a comment or string starting at `i`; returns the index after it, or `i` when there is none. */
function skip(text: string, i: number, lineComments: boolean): number {
  const ch = text[i];
  if (ch === '/' && text[i + 1] === '*') {
    const e = text.indexOf('*/', i + 2);
    return e === -1 ? text.length : e + 2;
  }
  if (lineComments && ch === '/' && text[i + 1] === '/') {
    const e = text.indexOf('\n', i);
    return e === -1 ? text.length : e;
  }
  if (ch === '"' || ch === "'") {
    let j = i + 1;
    while (j < text.length && text[j] !== ch && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
    return Math.min(j + 1, text.length);
  }
  return i;
}

function scanRules(source: string, from: number, to: number, lineComments: boolean): Rule[] {
  const text = source.slice(0, to);
  const rules: Rule[] = [];
  let depth = 0;
  let selStart = -1;
  let open = -1;
  for (let i = from; i < to; ) {
    const j = skip(text, i, lineComments);
    if (j !== i) {
      if (depth === 0 && selStart === -1 && (text[i] === '"' || text[i] === "'")) selStart = i;
      i = j;
      continue;
    }
    const ch = text[i];
    if (depth === 0 && selStart === -1 && !/\s/.test(ch) && ch !== ';' && ch !== '}') selStart = i;
    if (ch === '{') {
      if (depth === 0) open = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) depth--;
      if (depth === 0 && open !== -1 && selStart !== -1) {
        rules.push({ selector: text.slice(selStart, open).trim().replace(/\s+/g, ' '), start: selStart, open, close: i });
        open = -1;
        selStart = -1;
      }
    } else if (ch === ';' && depth === 0) selStart = -1;
    i++;
  }
  return rules;
}

/** Declarations directly inside a rule (nested rules are skipped). */
function scanDecls(source: string, rule: Rule, lineComments: boolean): { decls: Decl[]; hasOther: boolean } {
  const decls: Decl[] = [];
  let hasOther = false;
  let segStart = -1;
  let depth = 0;
  let parens = 0;
  const end = (stop: number, semi: boolean) => {
    if (segStart !== -1) {
      const seg = source.slice(segStart, stop);
      const m = /^([-\w]+)\s*:\s*/.exec(seg);
      if (m) {
        const valueEnd = segStart + seg.replace(/\s+$/, '').length;
        decls.push({ prop: m[1].toLowerCase(), start: segStart, valueStart: segStart + m[0].length, valueEnd, end: semi ? stop + 1 : valueEnd, semi });
      } else hasOther = true;
    }
    segStart = -1;
  };
  for (let i = rule.open + 1; i < rule.close; ) {
    const j = skip(source.slice(0, rule.close), i, lineComments);
    if (j !== i) {
      if (source[i] === '/') {
        if (depth === 0 && segStart === -1) hasOther = true;
      } else if (segStart === -1 && depth === 0) segStart = i;
      i = j;
      continue;
    }
    const ch = source[i];
    if (depth === 0 && segStart === -1 && !/\s/.test(ch) && ch !== ';') segStart = i;
    if (ch === '(') parens++;
    else if (ch === ')') parens = Math.max(0, parens - 1);
    else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        hasOther = true;
        segStart = -1;
      }
    } else if (ch === ';' && depth === 0 && parens === 0) {
      if (segStart !== -1 && segStart < i) end(i, true);
      segStart = -1;
    }
    i++;
  }
  if (depth === 0) end(rule.close, false);
  return { decls, hasOther };
}

const lineStartOf = (s: string, i: number) => s.lastIndexOf('\n', i - 1) + 1;

function lineEndOf(s: string, i: number): number {
  const n = s.indexOf('\n', i);
  return n === -1 ? s.length : n + 1;
}

const onlyWs = (s: string) => /^[ \t]*$/.test(s);

/** Indentation of the first declaration that sits on its own line, in the rule or (fallback) the block. */
function declIndent(source: string, decls: Decl[]): string | null {
  for (const d of decls) {
    const ls = lineStartOf(source, d.start);
    const before = source.slice(ls, d.start);
    if (onlyWs(before)) return before;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Scoped block editing

type Block = { block: SFCStyleBlock; from: number; to: number; lineComments: boolean };

function scopedBlock(sfc: Sfc): Block | null {
  const block = sfc.styles.find((s) => s.scoped && !s.module);
  if (!block) return null;
  return { block, from: block.loc.start.offset, to: block.loc.end.offset, lineComments: !!block.lang && block.lang !== 'css' };
}

function selectorFor(className: string, state: PseudoState | null): string {
  return `.${className}${state ? ':' + state : ''}`;
}

function blockIndent(source: string, b: Block): string {
  for (const r of scanRules(source, b.from, b.to, b.lineComments)) {
    const ind = declIndent(source, scanDecls(source, r, b.lineComments).decls);
    if (ind !== null) return ind;
  }
  return DEFAULT_INDENT;
}

function removeDecl(ms: MagicString, source: string, b: Block, className: string, state: PseudoState | null, property: StyleProp): void {
  const sel = selectorFor(className, state);
  const rule = scanRules(source, b.from, b.to, b.lineComments).find((r) => r.selector === sel);
  if (!rule) return;
  const { decls, hasOther } = scanDecls(source, rule, b.lineComments);
  const targets = decls.filter((d) => d.prop === property);
  if (targets.length === 0) return;
  if (!hasOther && targets.length === decls.length) return removeRule(ms, source, rule);
  for (const d of targets) {
    const ls = lineStartOf(source, d.start);
    const le = lineEndOf(source, d.end);
    if (onlyWs(source.slice(ls, d.start)) && /^[ \t]*\r?\n?$/.test(source.slice(d.end, le))) ms.remove(ls, le);
    else {
      let e = d.end;
      while (e < rule.close && (source[e] === ' ' || source[e] === '\t')) e++;
      ms.remove(d.start, e);
    }
  }
}

function removeRule(ms: MagicString, source: string, rule: Rule): void {
  const ls = lineStartOf(source, rule.start);
  const le = lineEndOf(source, rule.close + 1);
  const ownLines = onlyWs(source.slice(ls, rule.start)) && /^[ \t]*\r?\n?$/.test(source.slice(rule.close + 1, le));
  if (!ownLines) {
    ms.remove(rule.start, rule.close + 1);
    return;
  }
  let from = ls;
  let to = le;
  // Drop one blank line that separated this rule from its neighbour.
  const prevStart = ls > 0 ? lineStartOf(source, ls - 1) : ls;
  const nextEnd = lineEndOf(source, le);
  if (ls > 0 && /^[ \t]*\r?\n$/.test(source.slice(prevStart, ls))) from = prevStart;
  else if (le < source.length && /^[ \t]*\r?\n$/.test(source.slice(le, nextEnd))) to = nextEnd;
  ms.remove(from, to);
}

function setDecl(ms: MagicString, loc: Located, b: Block | null, className: string, state: PseudoState | null, property: StyleProp, value: string): void {
  const { source, eol } = loc;
  const sel = selectorFor(className, state);
  if (!b) {
    const rule = `${sel} {${eol}${DEFAULT_INDENT}${property}: ${value};${eol}}`;
    const lead = source.length === 0 || source.endsWith('\n') ? eol : eol + eol;
    ms.append(`${lead}<style scoped>${eol}${rule}${eol}</style>${eol}`);
    return;
  }
  const rule = scanRules(source, b.from, b.to, b.lineComments).find((r) => r.selector === sel);
  if (!rule) {
    const indent = blockIndent(source, b);
    const text = `${sel} {${eol}${indent}${property}: ${value};${eol}}`;
    const content = source.slice(b.from, b.to);
    const nonEmpty = content.trim() !== '';
    const lastNl = content.lastIndexOf('\n');
    if (lastNl !== -1 && onlyWs(content.slice(lastNl + 1))) {
      ms.appendLeft(b.from + lastNl + 1, `${nonEmpty ? eol : ''}${text}${eol}`);
    } else ms.appendLeft(b.to, `${eol}${nonEmpty ? eol : ''}${text}${eol}`);
    return;
  }
  const { decls } = scanDecls(source, rule, b.lineComments);
  const same = decls.filter((d) => d.prop === property);
  if (same.length > 0) {
    const d = same[same.length - 1];
    ms.overwrite(d.valueStart, d.valueEnd, value);
    return;
  }
  const decl = `${property}: ${value};`;
  const body = source.slice(rule.open + 1, rule.close);
  const multiline = body.includes('\n');
  const last = decls[decls.length - 1];
  if (multiline) {
    const indent = declIndent(source, decls) ?? blockIndent(source, b);
    if (last) ms.appendLeft(last.end, `${last.semi ? '' : ';'}${eol}${indent}${decl}`);
    else ms.appendLeft(rule.open + 1, `${eol}${indent}${decl}`);
  } else if (last) ms.appendLeft(last.end, `${last.semi ? '' : ';'} ${decl}`);
  else ms.overwrite(rule.open, rule.close + 1, `{ ${decl} }`);
}

// ---------------------------------------------------------------------------------------------
// Inline

function setInline(ms: MagicString, loc: Located, property: StyleProp, value: string | null): EditResult | null {
  const attr = (loc.node.props ?? []).find((p) => p.type === ATTRIBUTE && p.name === 'style');
  if (!attr) {
    if (value !== null) insertAttr(ms, loc, `style="${property}: ${value}"`);
    return null;
  }
  const raw = attr.loc.source;
  const q = raw.endsWith('"') ? '"' : raw.endsWith("'") ? "'" : null;
  const current = attr.value?.content ?? '';
  const parts = current.split(';');
  const idx = parts.findIndex((p) => new RegExp(`^\\s*${escapeRe(property)}\\s*:`, 'i').test(p));
  if (value === null) {
    if (idx === -1) return null;
    parts.splice(idx, 1);
    if (idx === 0 && parts.length > 0) parts[0] = parts[0].replace(/^\s+/, '');
  } else if (idx !== -1) {
    const m = /^(\s*[-\w]+\s*:\s*)(.*?)(\s*)$/s.exec(parts[idx])!;
    parts[idx] = m[1] + value + m[3];
  } else {
    const trimmed = current.replace(/\s+$/, '');
    if (trimmed === '') parts.splice(0, parts.length, `${property}: ${value}`);
    else if (trimmed.endsWith(';')) parts.splice(0, parts.length, ...(trimmed + ' ' + `${property}: ${value}`).split(';'));
    else parts.splice(0, parts.length, ...(trimmed + `; ${property}: ${value}`).split(';'));
  }
  const next = parts.join(';');
  if (next.replace(/[\s;]/g, '') === '') {
    removeAttr(ms, loc, attr);
    return null;
  }
  if (q && !next.includes(q)) {
    const vs = attr.loc.start.offset + raw.indexOf(q) + 1;
    ms.overwrite(vs, attr.loc.end.offset - 1, next);
  } else ms.overwrite(attr.loc.start.offset, attr.loc.end.offset, `style="${next}"`);
  return null;
}

// ---------------------------------------------------------------------------------------------

export function applyStyle(source: string, entry: SourceEntry, op: StyleOp, ctx: StyleContext, fileBase: string): EditResult {
  const { property, state } = op;
  const value = op.value === null ? null : op.value.trim();
  if (value !== null && (value === '' || /[;{}<>\r\n]|\/\*|\*\//.test(value))) return fail('unsupported');
  const loc = locate(source, entry);
  if ('fail' in loc) return fail(loc.fail);
  const ms = new MagicString(source);

  if (ctx.strategy === 'inline') {
    if (state) return fail('unsupported', 'inline styles cannot target a state');
    if (value !== null && value.includes('"')) return fail('unsupported');
    return setInline(ms, loc, property, value) ?? { ok: true, text: ms.toString() };
  }

  const sfc = parseSfc(source, entry.file);
  if (!sfc) return fail('notFound');
  const node = loc.node;
  const bases = generatedBases(sfc, node, ctx, fileBase);
  const generated = findGenerated(node, bases.all);
  const block = scopedBlock(sfc);

  let removeUtilities: string[] = [];
  const abbr = spacingAbbr(property);
  const strategy = ctx.strategy;
  if (abbr && (strategy === 'tailwind' || (strategy === 'vuetify' && !state))) {
    const re = utilityMatcher(strategy, abbr, state);
    removeUtilities = staticClasses(node).filter((c) => re.test(c));
    const cls = value === null ? null : utilityClass(strategy, abbr, value, state);
    if (value === null || cls) {
      rewriteClasses(ms, loc, removeUtilities, cls);
      // A scoped declaration for the same property would fight with the utility.
      if (generated && block) removeDecl(ms, source, block, generated, state, property);
      return { ok: true, text: ms.toString() };
    }
  }

  if (value === null) {
    if (generated && block) removeDecl(ms, source, block, generated, state, property);
    return { ok: true, text: ms.toString() };
  }
  const className = generated ?? newGeneratedName(source, sfc, node, bases.preferred);
  rewriteClasses(ms, loc, removeUtilities, className);
  setDecl(ms, loc, block, className, state, property, value);
  return { ok: true, text: ms.toString() };
}
