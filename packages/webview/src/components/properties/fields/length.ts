const UNITS = 'px|rem|em|%|vh|vw|vmin|vmax|svh|dvh|lvh|ch|ex|pt|fr|deg|s|ms';
const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
const WITH_UNIT = new RegExp(`^(-?(?:\\d+\\.?\\d*|\\.\\d+))(${UNITS})$`, 'i');
const KEYWORDS = new Set(['auto', 'none', 'normal', 'inherit', 'initial', 'unset', 'revert', 'fit-content', 'min-content', 'max-content']);
const FUNCTION = /^(calc|min|max|clamp|var)\(.+\)$/i;

/**
 * Turns what the user typed in a numeric field into a CSS value: a bare number gets `unit`
 * (`16` → `16px`), numbers with a unit, keywords and `calc()`/`var()` stay as typed.
 * `null` means "remove the value" (empty field); `undefined` means the text is not a valid value.
 */
export function normalizeLength(input: string, unit: string): string | null | undefined {
  const v = input.trim();
  if (v === '') return null;
  if (NUMBER.test(v)) return `${trimNumber(Number(v))}${unit}`;
  if (WITH_UNIT.test(v) || FUNCTION.test(v)) return v;
  return KEYWORDS.has(v.toLowerCase()) ? v.toLowerCase() : undefined;
}

/** A plain number only (number props): `undefined` for anything else, `null` for empty. */
export function normalizeNumber(input: string): string | null | undefined {
  const v = input.trim();
  if (v === '') return null;
  return NUMBER.test(v) ? trimNumber(Number(v)) : undefined;
}

/** Adds `delta` to the number in `value`, keeping its unit, never below `min`. A keyword counts as 0 with `unit`. */
export function stepLength(value: string, delta: number, unit: string, min = -Infinity): string {
  const v = value.trim();
  const next = (n: number) => trimNumber(Math.max(min, n + delta));
  const m = WITH_UNIT.exec(v);
  if (m) return `${next(Number(m[1]))}${m[2]}`;
  if (NUMBER.test(v)) return `${next(Number(v))}${unit}`;
  return `${next(0)}${unit}`;
}

/** Avoids `0.6000000000000001` from float steps. */
function trimNumber(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}
