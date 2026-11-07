import type { SourceEntry } from '@codeframe/core';

export type IdCollision = { id: string; a: string; b: string };

const place = (e: SourceEntry) => `${e.file}:${e.line}:${e.column}`;

/**
 * Ids are 32-bit hashes of `file:offset`, so two places can (rarely) get the same id; the map
 * would then point one of them at the wrong source. Returns every id in `entries` (the new entries
 * of `file`) that some other place already uses, in this file or in the others.
 */
export function findIdCollisions(byFile: Map<string, SourceEntry[]>, file: string, entries: SourceEntry[]): IdCollision[] {
  const seen = new Map<string, string>();
  for (const [f, list] of byFile) if (f !== file) for (const e of list) seen.set(e.id, place(e));
  const out: IdCollision[] = [];
  for (const e of entries) {
    const here = place(e);
    const other = seen.get(e.id);
    if (other !== undefined && other !== here) out.push({ id: e.id, a: other, b: here });
    else seen.set(e.id, here);
  }
  return out;
}
