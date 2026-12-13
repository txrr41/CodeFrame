import { parse } from '@vue/compiler-sfc';
import type { AstNode } from './locate.js';

const ELEMENT = 1;
export const pascal = (s: string) => s.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());

/** True when some element of the template uses the component `name` (PascalCase or kebab-case). */
export function usesComponent(templateAst: AstNode, name: string): boolean {
  const target = pascal(name);
  const walk = (n: AstNode): boolean =>
    (n.type === ELEMENT && n.tag !== undefined && pascal(n.tag) === target) || (n.children ?? []).some(walk);
  return walk(templateAst);
}

const DIRECTIVE = 7;
const INTERPOLATION = 5;

/**
 * True when the file still refers to the component `name`: as a tag, as an identifier in a template
 * expression (`:is="B"`, `{{ B }}`), or anywhere in the scripts other than its import lines.
 */
export function usesName(source: string, templateAst: AstNode | null, name: string): boolean {
  if (templateAst && usesComponent(templateAst, name)) return true;
  const word = new RegExp(`(^|[^\\w$.])${name.replace(/[$]/g, '\\$')}(?![\\w$])`);
  const exprs: string[] = [];
  const walk = (n: AstNode) => {
    const anyN = n as AstNode & { content?: unknown };
    if (n.type === INTERPOLATION) exprs.push(String((anyN.content as { content?: string } | undefined)?.content ?? ''));
    for (const p of n.props ?? []) {
      const exp = (p as { exp?: { content?: string } }).exp;
      if (p.type === DIRECTIVE && exp?.content) exprs.push(exp.content);
    }
    (n.children ?? []).forEach(walk);
  };
  if (templateAst) walk(templateAst);
  if (exprs.some((e) => word.test(e))) return true;
  let descriptor;
  try {
    descriptor = parse(source).descriptor;
  } catch {
    return true;
  }
  const code = [descriptor.script?.content ?? '', descriptor.scriptSetup?.content ?? '']
    .join('\n')
    .replace(IMPORT_RE, '')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  return word.test(code);
}

/** Whether `<script setup>` imports `name` as a default import. */
export function hasImport(source: string, name: string): boolean {
  return findImport(source, name) !== null;
}

function findImport(source: string, name: string): { start: number; end: number; path: string } | null {
  let block;
  try {
    block = parse(source).descriptor.scriptSetup;
  } catch {
    return null;
  }
  if (!block) return null;
  const from = block.loc.start.offset;
  const body = source.slice(from, block.loc.end.offset);
  const re = new RegExp(`^[ \\t]*import[ \\t]+${name.replace(/[$]/g, '\\$')}[ \\t]+from[ \\t]*['"]([^'"\\n]+)['"][ \\t]*;?[ \\t]*(?:\\/\\/[^\\n]*)?(?:\\r?\\n|$)`, 'm');
  const m = re.exec(body);
  return m ? { start: from + m.index, end: from + m.index + m[0].length, path: m[1] } : null;
}

/** Removes the line `import <name> from '...'` of `<script setup>`; null when there is none. */
export function removeImport(source: string, name: string): string | null {
  const r = findImport(source, name);
  return r ? source.slice(0, r.start) + source.slice(r.end) : null;
}

/** Path segments with `.` dropped and `x/..` collapsed. */
function normalise(path: string): string[] {
  const out: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..' && out.length > 0 && out[out.length - 1] !== '..') out.pop();
    else out.push(seg);
  }
  return out;
}

/** `./components/B.vue` for the file `to` seen from the file `from` (both relative to the same root). */
export function relativeSpecifier(from: string, to: string): string {
  const a = normalise(from).slice(0, -1);
  const b = normalise(to);
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const up = a.length - i;
  return (up === 0 ? './' : '../'.repeat(up)) + b.slice(i).join('/');
}

export type TextEdit = { from: number; to: number; text: string };

const IMPORT_RE = /^[ \t]*import\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?['"][^'"\n]+['"][ \t]*;?[ \t]*(?:\/\/[^\n]*)?(?:\r?\n|$)/gm;
const CLAUSE_RE = /^[ \t]*import\s+(?:type\s+)?([^'";]*?)\s*\bfrom\s*['"]/gm;

/**
 * How some import of `<script setup>` binds the identifier `name`: the path of a default (non-type)
 * import, `'other'` for any other form (named, namespace, type-only), null when none binds it.
 */
function bindingOf(body: string, name: string): { path: string } | 'other' | null {
  for (const m of body.matchAll(CLAUSE_RE)) {
    const clause = m[1];
    const typeOnly = /^[ \t]*import\s+type\s/.test(m[0]);
    const named = /\{([^}]*)\}/.exec(clause);
    const rest = named ? clause.replace(named[0], '') : clause;
    const defaults = [...rest.matchAll(/(\*\s*as\s+)?([\w$]+)/g)].filter((x) => x[2] !== 'as');
    for (const d of defaults)
      if (d[2] === name) {
        if (typeOnly || d[1]) return 'other';
        const path = /from\s*['"]([^'"\n]+)['"]/.exec(body.slice(m.index))?.[1];
        return path === undefined ? 'other' : { path };
      }
    for (const part of (named ? named[1] : '').split(',')) {
      const t = /^\s*(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part);
      if (t && (t[2] ?? t[1]) === name) return 'other';
    }
  }
  return null;
}

/** The path segments of `p` with a `.vue` extension, as a string. */
const withVue = (segs: string[]) => {
  const out = [...segs];
  if (out.length > 0 && !/\.vue$/.test(out[out.length - 1])) out[out.length - 1] += '.vue';
  return out.join('/');
};

/**
 * Whether the import specifier `spec`, written in the file `from`, names the file `to` (both relative
 * to the same root). Relative paths are resolved; an alias such as `@/x/A.vue` or `~/x/A.vue` matches
 * when `to` ends with `x/A.vue`. A bare package name never matches.
 */
export function sameModule(spec: string, from: string, to: string): boolean {
  const target = withVue(normalise(to));
  if (/^\.\.?\//.test(spec)) return withVue(normalise(normalise(from).slice(0, -1).join('/') + '/' + spec)) === target;
  const alias = /^(?:@@|~@|@|~)\/(.+)$/.exec(spec);
  if (!alias) return false;
  const rest = withVue(normalise(alias[1]));
  return target === rest || target.endsWith('/' + rest);
}

/**
 * The edit that makes `<script setup>` of the file `fromFile` import `name` from the file `toFile`:
 * null when it already does (by any path that names that file), `'nameTaken'` when the name is bound
 * to something else, `'noScriptSetup'` when only a plain `<script>` exists.
 */
export function addImport(source: string, name: string, fromFile: string, toFile: string, eol: string): TextEdit | null | 'nameTaken' | 'noScriptSetup' {
  const specifier = relativeSpecifier(fromFile, toFile);
  let descriptor;
  try {
    descriptor = parse(source).descriptor;
  } catch {
    return 'noScriptSetup';
  }
  const block = descriptor.scriptSetup;
  if (!block) {
    if (descriptor.script) return 'noScriptSetup';
    const line = `import ${name} from '${specifier}'`;
    const at = source.search(/<template\b/);
    if (at < 0) return 'noScriptSetup';
    return { from: at, to: at, text: `<script setup>${eol}${line}${eol}</script>${eol}${eol}` };
  }
  const from = block.loc.start.offset;
  const body = source.slice(from, block.loc.end.offset);
  const bound = bindingOf(body, name);
  if (bound !== null) return bound !== 'other' && sameModule(bound.path, fromFile, toFile) ? null : 'nameTaken';
  let last: RegExpExecArray | null = null;
  for (const m of body.matchAll(IMPORT_RE)) last = m;
  if (last) {
    const at = from + last.index + last[0].length;
    const indent = /^[ \t]*/.exec(last[0])![0];
    const quote = /(['"])[^'"\n]+\1/.exec(last[0].replace(/\/\/.*/, ''))?.[1] ?? "'";
    const semi = /;[ \t]*(?:\/\/[^\n]*)?\r?\n?$/.test(last[0]) ? ';' : '';
    const line = `import ${name} from ${quote}${specifier}${quote}${semi}`;
    return { from: at, to: at, text: (/\n$/.test(last[0]) ? '' : eol) + indent + line + eol };
  }
  const line = `import ${name} from '${specifier}'`;
  const lead = /^[ \t]*\r?\n/.exec(body);
  return lead ? { from: from + lead[0].length, to: from + lead[0].length, text: line + eol } : { from, to: from, text: eol + line + eol };
}
