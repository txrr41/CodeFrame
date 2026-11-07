import type { SourceEntry } from '@codeframe/core';

export type ScopeTarget = { scope: 'instance' | 'component'; id: string; file: string; usages: number };

const pascal = (tag: string) => tag.replace(/(^|-)([a-zA-Z0-9])/g, (_, __, c: string) => c.toUpperCase());

function countUses(name: string, entries: Record<string, SourceEntry>): number {
  const key = pascal(name);
  let n = 0;
  for (const e of Object.values(entries)) if (e.kind === 'component' && pascal(e.tag) === key) n++;
  return n;
}

const componentName = (file: string) => (file.split('/').pop() ?? file).replace(/\.vue$/, '');

/** Spec 7.2.1: where an edit on this node can land. The first target is the default. */
export function scopeTargets(node: { ownId?: string; useIds: string[] }, entries: Record<string, SourceEntry>): ScopeTarget[] {
  const own = node.ownId ? entries[node.ownId] : undefined;
  const out: ScopeTarget[] = [];
  const use = node.useIds.length ? entries[node.useIds[0]] : undefined;
  if (use) out.push({ scope: 'instance', id: use.id, file: use.file, usages: countUses(use.tag, entries) });
  if (own) {
    if (use) out.push({ scope: 'component', id: own.id, file: own.file, usages: countUses(use.tag, entries) });
    else {
      const n = countUses(componentName(own.file), entries);
      out.push({ scope: 'component', id: own.id, file: own.file, usages: n === 0 ? 1 : n });
    }
  }
  return out;
}
