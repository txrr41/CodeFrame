import { parse } from '@vue/compiler-sfc';
import type { AstNode } from './locate.js';

const ELEMENT = 1;
const pascal = (s: string) => s.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());

/** True when some element of the template uses the component `name` (PascalCase or kebab-case). */
export function usesComponent(templateAst: AstNode, name: string): boolean {
  const target = pascal(name);
  const walk = (n: AstNode): boolean =>
    (n.type === ELEMENT && n.tag !== undefined && pascal(n.tag) === target) || (n.children ?? []).some(walk);
  return walk(templateAst);
}

/** Whether `<script setup>` imports `name` as a default import. */
export function hasImport(source: string, name: string): boolean {
  return findImport(source, name) !== null;
}

function findImport(source: string, name: string): { start: number; end: number } | null {
  let block;
  try {
    block = parse(source).descriptor.scriptSetup;
  } catch {
    return null;
  }
  if (!block) return null;
  const from = block.loc.start.offset;
  const body = source.slice(from, block.loc.end.offset);
  const re = new RegExp(`^[ \\t]*import[ \\t]+${name.replace(/[$]/g, '\\$')}[ \\t]+from[ \\t]*['"][^'"\\n]+['"][ \\t]*;?[ \\t]*(?:\\r?\\n|$)`, 'm');
  const m = re.exec(body);
  return m ? { start: from + m.index, end: from + m.index + m[0].length } : null;
}

/** Removes the line `import <name> from '...'` of `<script setup>`; null when there is none. */
export function removeImport(source: string, name: string): string | null {
  const r = findImport(source, name);
  return r ? source.slice(0, r.start) + source.slice(r.end) : null;
}
