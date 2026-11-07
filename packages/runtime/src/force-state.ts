import type { PseudoState } from '@codeframe/core';

const STYLE_ATTR = 'data-cf-force';
const STATES: PseudoState[] = ['hover', 'focus', 'active'];

function mark(state: PseudoState) {
  return `data-cf-force-${state}`;
}

type AnyRule = CSSRule & { selectorText?: string; cssRules?: CSSRuleList; media?: MediaList; conditionText?: string };

function convert(rules: CSSRuleList, state: PseudoState): string {
  const has = new RegExp(`:${state}(?![\\w-])`);
  const all = new RegExp(`:${state}(?![\\w-])`, 'g');
  let out = '';
  for (const rule of Array.from(rules)) {
    const r = rule as AnyRule;
    if (r.selectorText !== undefined) {
      const sels = r.selectorText.split(',').filter((s) => has.test(s));
      if (sels.length === 0) continue;
      const replaced = sels.map((s) => s.trim().replace(all, `[${mark(state)}]`)).join(', ');
      out += `${replaced} { ${(r as CSSStyleRule).style.cssText} }\n`;
    } else if (r.cssRules) {
      const inner = convert(r.cssRules, state);
      if (!inner) continue;
      if (r.media) out += `@media ${r.media.mediaText} {\n${inner}}\n`;
      else if (r.conditionText !== undefined) out += `@supports ${r.conditionText} {\n${inner}}\n`;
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
