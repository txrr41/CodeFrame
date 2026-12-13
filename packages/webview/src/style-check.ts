import type { StyleProp } from '@codeframe/core';

/** How long the panel waits for the edited value to show (HMR) before saying another rule wins. */
export const OVERRIDE_CHECK = { settleMs: 1500 };

/** Numbers without a unit only mean the same thing computed for these. */
const UNITLESS = new Set<StyleProp>(['opacity', 'font-weight']);
/** Keywords that come back unchanged from getComputedStyle. */
const KEYWORDS = new Set<StyleProp>(['display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'border-style', 'text-align']);
const GLOBAL = new Set(['auto', 'inherit', 'initial', 'unset', 'revert', 'revert-layer']);
const NUMBER = /^(-?\d*\.?\d+)(px)?$/;

/**
 * True only when the computed value surely is not the one written: px lengths (or unitless numbers for
 * opacity and font-weight) compared as numbers, and a few keywords as text. `auto`, percentages, `var()`,
 * `calc()`, em/rem, colors and anything else are never compared.
 */
export function styleMismatch(property: StyleProp, requested: string, computed: string | undefined): boolean {
  const r = requested.trim().toLowerCase();
  const c = (computed ?? '').trim().toLowerCase();
  if (!c || GLOBAL.has(r)) return false;
  const rn = NUMBER.exec(r);
  if (rn) {
    if (rn[2] === undefined && Number(rn[1]) !== 0 && !UNITLESS.has(property)) return false;
    const cn = NUMBER.exec(c);
    if (!cn) return false;
    return Math.abs(Number(cn[1]) - Number(rn[1])) > 0.5;
  }
  if (KEYWORDS.has(property) && /^[a-z-]+$/.test(r)) return c !== r;
  return false;
}
