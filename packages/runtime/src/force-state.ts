import type { PseudoState } from '@codeframe/core';

const STYLE_ATTR = 'data-cf-force';
const STATES: PseudoState[] = ['hover', 'focus', 'active'];

function mark(state: PseudoState) {
  return `data-cf-force-${state}`;
}

type AnyRule = CSSRule & { selectorText?: string; cssRules?: CSSRuleList };

/** Splits a selector list on top-level commas (not inside (), [] or quotes; honors backslash escapes). */
function splitSelectors(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') i++;
    else if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Resolves a nested selector against its parent (`&` is the parent; no `&` means a descendant). */
function resolveNested(parent: string, child: string): string {
  const parents = splitSelectors(parent);
  const ref = parents.length > 1 ? `:is(${parent})` : parent;
  return splitSelectors(child)
    .map((c) => (c.includes('&') ? c.replace(/&/g, ref) : `${ref} ${c}`))
    .join(', ');
}

function convert(rules: CSSRuleList, state: PseudoState, parent?: string): string {
  const has = new RegExp(`(?<!\\\\):${state}(?![\\w-])`);
  const all = new RegExp(`(?<!\\\\):${state}(?![\\w-])`, 'g');
  let out = '';
  for (const rule of Array.from(rules)) {
    const r = rule as AnyRule;
    if (r.selectorText !== undefined) {
      const selector = parent === undefined ? r.selectorText : resolveNested(parent, r.selectorText);
      const sels = splitSelectors(selector).filter((s) => has.test(s));
      if (sels.length > 0) {
        const replaced = sels.map((s) => s.replace(all, `[${mark(state)}]`)).join(', ');
        out += `${replaced} { ${(r as CSSStyleRule).style.cssText} }\n`;
      }
      // Nested CSS: rules inside a style rule.
      if (r.cssRules && r.cssRules.length > 0) out += convert(r.cssRules, state, selector);
    } else if (r.cssRules) {
      // Grouping at-rule (@media, @supports, @layer, @container...): keep its own prelude.
      const inner = convert(r.cssRules, state, parent);
      const head = r.cssText.slice(0, r.cssText.indexOf('{')).trim();
      if (inner && head) out += `${head} {\n${inner}}\n`;
    }
  }
  return out;
}

/**
 * Makes `:<state>` rules apply to `el` by copying them with the pseudo replaced by an attribute.
 * `el` or `state` null clears the mark and the generated sheet.
 */
export function forceState(doc: Document, el: Element | null, state: PseudoState | null): void {
  for (const s of STATES) doc.querySelectorAll(`[${mark(s)}]`).forEach((e) => e.removeAttribute(mark(s)));
  doc.querySelectorAll(`style[${STYLE_ATTR}]`).forEach((s) => s.remove());
  if (!el || !state) return;

  let css = '';
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      css += convert(sheet.cssRules, state);
    } catch {
      // Cross-origin sheet: rules are not readable.
    }
  }
  const style = doc.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = css;
  doc.head.append(style);
  el.setAttribute(mark(state), '');
}
