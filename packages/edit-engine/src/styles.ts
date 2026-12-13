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

type Strategy = 'vuetify' | 'tailwind';
/** A property that can be written as a utility class: which classes it replaces and the class for a value. */
type Utility = { matches: (c: string) => boolean; classFor: (value: string) => string | null };

function spacingUtility(strategy: Strategy, property: StyleProp, state: PseudoState | null): Utility | null {
  const m = SPACING.exec(property);
  if (!m) return null;
  const abbr = m[1][0] + m[2][0];
  const matcher = utilityMatcher(strategy, abbr, state);
  return { matches: (c) => matcher.test(c), classFor: (value) => utilityClass(strategy, abbr, value, state) };
}

const DISPLAY_SETS = {
  vuetify: ['d-flex', 'd-inline-flex', 'd-block', 'd-inline', 'd-inline-block', 'd-none'],
  tailwind: ['block', 'inline-block', 'inline', 'flex', 'inline-flex', 'grid', 'inline-grid', 'hidden', 'contents'],
};
const DISPLAY_VALUES: Record<Strategy, Record<string, string>> = {
  vuetify: { flex: 'd-flex', 'inline-flex': 'd-inline-flex', block: 'd-block', none: 'd-none' },
  tailwind: { flex: 'flex', 'inline-flex': 'inline-flex', grid: 'grid', 'inline-grid': 'inline-grid', block: 'block', 'inline-block': 'inline-block', none: 'hidden' },
};
const DIRECTION_SETS = {
  vuetify: ['flex-row', 'flex-column', 'flex-row-reverse', 'flex-column-reverse'],
  tailwind: ['flex-row', 'flex-col', 'flex-row-reverse', 'flex-col-reverse'],
};
const DIRECTION_VALUES: Record<Strategy, Record<string, string>> = {
  vuetify: { row: 'flex-row', column: 'flex-column' },
  tailwind: { row: 'flex-row', column: 'flex-col' },
};

function layoutUtility(strategy: Strategy, sets: Record<Strategy, string[]>, values: Record<Strategy, Record<string, string>>, state: PseudoState | null): Utility {
  const prefix = strategy === 'tailwind' && state ? `${state}:` : '';
  const set = new Set(sets[strategy].map((c) => prefix + c));
  return {
    matches: (c) => set.has(c),
    classFor: (value) => {
      const cls = values[strategy][value.trim()];
      return cls === undefined ? null : prefix + cls;
    },
  };
}

/** The utility form of `property` for the strategy (Vuetify: only without `state`), or null when it has none. */
function utilityFor(strategy: StyleContext['strategy'], property: StyleProp, state: PseudoState | null): Utility | null {
  if (strategy !== 'vuetify' && strategy !== 'tailwind') return null;
  if (strategy === 'vuetify' && state) return null;
  if (property === 'display') return layoutUtility(strategy, DISPLAY_SETS, DISPLAY_VALUES, state);
  if (property === 'flex-direction') return layoutUtility(strategy, DIRECTION_SETS, DIRECTION_VALUES, state);
  return spacingUtility(strategy, property, state);
}

/** The utility class for `value`, or null when the value does not fit the scale. */
function utilityClass(strategy: Strategy, abbr: string, value: string, state: PseudoState | null): string | null {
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

function utilityMatcher(strategy: Strategy, abbr: string, state: PseudoState | null): RegExp {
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
  const isRoot = !!root && root.loc.start.offset === node.loc.start.offset;
  const rootClass = root && !isRoot ? staticClasses(root).find((c) => !c.includes('__') && !isUtilityClass(c)) : undefined;
  const bem = ctx.bem && rootClass ? `${rootClass}__${tag}` : null;
  return { preferred: bem ?? file, all: bem ? [bem, file] : [file] };
}

const UTILITY_PREFIX =
  /^(d|ma|mx|my|mt|mb|ml|mr|ms|me|pa|px|py|pt|pb|pl|pr|ps|pe|ga|gap|text|font|bg|align|justify|flex|order|elevation|rounded|border|w|h|min|max|position|overflow|float|fill|grid|col|row|offset|space|inset|top|bottom|left|right|z|opacity|shadow|cursor)(-|$)/;

/** Vuetify/Tailwind-like utility classes are not a BEM block. */
function isUtilityClass(c: string): boolean {
  return c.includes(':') || c.includes('[') || /^-?[mp][tblrxyase]?-n?\d/.test(c) || UTILITY_PREFIX.test(c) || /^(flex|grid|hidden|block|inline|relative|absolute|fixed|sticky|rounded|shadow|border|truncate|container)$/.test(c);
}

function findGenerated(node: AstNode, bases: string[]): string | null {
  const re = new RegExp(`^(${bases.map(escapeRe).join('|')})(-\\d+)?$`);
  return staticClasses(node).find((c) => re.test(c)) ?? null;
}

function newGeneratedName(source: string, sfc: Sfc, node: AstNode, base: string): string {
  const used = new Set<string>();
  walk(sfc.templateAst, (n) => {
    if (n.loc.start.offset !== node.loc.start.offset) for (const c of staticClasses(n)) used.add(c);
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
  let parens = 0;
  let selStart = -1;
  let open = -1;
  for (let i = from; i < to; ) {
    const j = skip(text, i, lineComments && parens === 0);
    if (j !== i) {
      if (depth === 0 && selStart === -1 && (text[i] === '"' || text[i] === "'")) selStart = i;
      i = j;
      continue;
    }
    const ch = text[i];
    if (depth === 0 && selStart === -1 && !/\s/.test(ch) && ch !== ';' && ch !== '}') selStart = i;
    if (ch === '(') parens++;
    else if (ch === ')') parens = Math.max(0, parens - 1);
    else if (ch === '{') {
      if (depth === 0) open = i;
      depth++;
      parens = 0;
    } else if (ch === '}') {
      if (depth > 0) depth--;
      parens = 0;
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

/** End of the last character in [from, to) that is neither whitespace nor part of a comment. */
function contentEnd(source: string, from: number, to: number, lineComments: boolean): number {
  const text = source.slice(0, to);
  let last = from;
  let parens = 0;
  for (let i = from; i < to; ) {
    const j = skip(text, i, lineComments && parens === 0);
    if (j !== i) {
      if (text[i] === '"' || text[i] === "'") last = j;
      i = j;
      continue;
    }
    if (text[i] === '(') parens++;
    else if (text[i] === ')') parens = Math.max(0, parens - 1);
    if (!/\s/.test(text[i])) last = i + 1;
    i++;
  }
  return last;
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
        const valueEnd = contentEnd(source, segStart + m[0].length, stop, lineComments);
        decls.push({ prop: m[1].toLowerCase(), start: segStart, valueStart: segStart + m[0].length, valueEnd, end: semi ? stop + 1 : valueEnd, semi });
      } else hasOther = true;
    }
    segStart = -1;
  };
  for (let i = rule.open + 1; i < rule.close; ) {
    const j = skip(source.slice(0, rule.close), i, lineComments && parens === 0);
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
  // Indented syntaxes (sass, stylus) cannot take a brace rule; `src` blocks live in another file.
  const block = sfc.styles.find((s) => s.scoped && !s.module && !s.src && !['sass', 'stylus', 'styl'].includes(s.lang ?? ''));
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

/** Removes the declaration; returns true when its rule was removed and no other rule uses the class. */
function removeDecl(ms: MagicString, source: string, b: Block, className: string, state: PseudoState | null, property: StyleProp): boolean {
  const sel = selectorFor(className, state);
  const rules = scanRules(source, b.from, b.to, b.lineComments);
  const rule = rules.find((r) => r.selector === sel);
  if (!rule) return false;
  const { decls, hasOther } = scanDecls(source, rule, b.lineComments);
  const targets = decls.filter((d) => d.prop === property);
  if (targets.length === 0) return false;
  if (!hasOther && targets.length === decls.length) {
    removeRule(ms, source, rule);
    const uses = new RegExp(`\\.${escapeRe(className)}(?![\\w-])`);
    return !rules.some((r) => r !== rule && uses.test(r.selector));
  }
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
  return false;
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
// The element's own rule

/** Shorthands that also set `property`. */
function shorthandsOf(property: StyleProp): string[] {
  const m = /^(margin|padding)-/.exec(property);
  if (m) return [m[1]];
  if (property === 'row-gap' || property === 'column-gap') return ['gap'];
  if (/^border-.*-radius$/.test(property)) return ['border-radius'];
  const side = /^border-(top|right|bottom|left)-width$/.exec(property);
  if (side) return ['border-width', `border-${side[1]}`, 'border'];
  if (property === 'border-style' || property === 'border-color') return ['border'];
  if (/^font-|^line-height$/.test(property)) return ['font'];
  if (property === 'flex-direction' || property === 'flex-wrap') return ['flex-flow', 'flex'];
  if (/^grid-template-/.test(property)) return ['grid-template', 'grid'];
  if (property === 'background-color') return ['background'];
  return [];
}

type OwnRule = { className: string; exact: boolean } | { shared: true };

/**
 * A rule `.<class>` (`:state`) in the scoped block for one of the element's static classes:
 * - one that declares `property` (or a shorthand of it), when only this element uses the class;
 * - else, with BEM, the element's own `block__element` rule (only this element uses the class);
 * - `shared`: such a declaring rule exists, but its class is on other elements too.
 */
function ownRule(source: string, sfc: Sfc, b: Block, node: AstNode, ctx: StyleContext, state: PseudoState | null, property: StyleProp): OwnRule | null {
  const classes = staticClasses(node);
  if (classes.length === 0) return null;
  const uses = new Map<string, number>();
  walk(sfc.templateAst, (n) => {
    for (const c of new Set(staticClasses(n))) uses.set(c, (uses.get(c) ?? 0) + 1);
  });
  const rules = scanRules(source, b.from, b.to, b.lineComments);
  const props = [property, ...shorthandsOf(property)];
  let shared = false;
  for (const c of classes) {
    const sel = selectorFor(c, state);
    const decls = rules.filter((r) => r.selector === sel).flatMap((r) => scanDecls(source, r, b.lineComments).decls);
    if (!decls.some((d) => props.includes(d.prop))) continue;
    if (uses.get(c) === 1) return { className: c, exact: decls.some((d) => d.prop === property) };
    shared = true;
  }
  if (ctx.bem) {
    const bem = classes.find((c) => c.includes('__') && uses.get(c) === 1 && rules.some((r) => r.selector === `.${c}`));
    if (bem) return { className: bem, exact: false };
  }
  return shared ? { shared: true } : null;
}

/** Quotes closed and parentheses matched (outside quotes); anything else would run into the next declaration. */
function balanced(value: string): boolean {
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return false;
  }
  return quote === null && depth === 0;
}

export function applyStyle(source: string, entry: SourceEntry, op: StyleOp, ctx: StyleContext, fileBase: string): EditResult {
  const { property, state } = op;
  const value = op.value === null ? null : op.value.trim();
  if (value !== null && (value === '' || /[;{}<>\r\n]|\/\*|\*\//.test(value) || !balanced(value))) return fail('unsupported');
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

  const utility = utilityFor(ctx.strategy, property, state);
  const usesUtilities = utility !== null;
  const removeUtilities = utility ? staticClasses(node).filter(utility.matches) : [];

  // The element's own rule (spec 7.6 "Estilo herdado"): a utility or a new class would lose to it, or
  // duplicate a BEM element rule. A generated class already in place keeps its own path below.
  const own = !generated && block ? ownRule(source, sfc, block, node, ctx, state, property) : null;
  if (own && 'className' in own) {
    if (value === null) {
      if (own.exact) {
        removeDecl(ms, source, block!, own.className, state, property);
        return { ok: true, text: ms.toString() };
      }
    } else {
      rewriteClasses(ms, loc, removeUtilities, null);
      setDecl(ms, loc, block, own.className, state, property, value);
      return { ok: true, text: ms.toString() };
    }
  }

  // A rule of a class shared with other elements declares the property: a utility would lose to it
  // (Vuetify 4 / Tailwind 4 layers); the generated class below comes later in the block and wins.
  if (usesUtilities && !(own && 'shared' in own && value !== null)) {
    const cls = value === null ? null : utility!.classFor(value);
    if (value === null || cls) {
      // A scoped declaration for the same property would fight with the utility.
      const unused = !!generated && !!block && removeDecl(ms, source, block, generated, state, property);
      rewriteClasses(ms, loc, unused ? [...removeUtilities, generated!] : removeUtilities, cls);
      return { ok: true, text: ms.toString() };
    }
  }

  if (value === null) {
    if (generated && block && removeDecl(ms, source, block, generated, state, property)) rewriteClasses(ms, loc, [generated], null);
    return { ok: true, text: ms.toString() };
  }
  const className = generated ?? newGeneratedName(source, sfc, node, bases.preferred);
  rewriteClasses(ms, loc, removeUtilities, className);
  setDecl(ms, loc, block, className, state, property, value);
  return { ok: true, text: ms.toString() };
}
