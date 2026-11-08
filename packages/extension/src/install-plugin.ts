import { parseModule } from 'magicast';

type Node = { type: string; start?: number | null; end?: number | null };
type CallNode = Node & { callee: Node & { name?: string } };
type ArrayNode = Node & { elements: (Node | null)[] };

/** Pure logic of the automatic plugin install (no `vscode` import, unit tested). */

export const DEFAULT_PLUGIN_SOURCE = '@codeframe/vite-plugin';

/** Candidates at the project root, first existing wins. */
export const VITE_CONFIG_NAMES = ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs'];

export type ViteConfigProposal = { ok: true; text: string } | { ok: false; reason: 'unsupported' | 'alreadyInstalled' };

const unsupported: ViteConfigProposal = { ok: false, reason: 'unsupported' };

/**
 * Adds `import codeframe from '<source>'` and `codeframe()` at the end of `plugins` when the config is
 * `defineConfig({ plugins: [...] })` or an exported object with a literal `plugins` array. Any other shape
 * (`lazyPlugins(() => [...])`, a function, `plugins` from a variable) is `unsupported`.
 * magicast only parses and locates; the edit is a text splice at the AST offsets (recast would re-print
 * indentation and line endings), so everything outside the two inserted spans stays byte-identical.
 */
export function proposeViteConfig(original: string, pluginSource: string = DEFAULT_PLUGIN_SOURCE): ViteConfigProposal {
  try {
    // The parser reports offsets in LF text: CRLF files are edited as LF and converted back; mixed endings are left alone.
    const crlf = original.includes('\r\n');
    if (crlf && original.replace(/\r\n/g, '').includes('\n')) return unsupported;
    const source = crlf ? original.replace(/\r\n/g, '\n') : original;
    // recast expands tabs while parsing, which shifts offsets: a same-length stand-in keeps them valid in `source`.
    const mod = parseModule(source.replace(/\t/g, ' '));
    const exported = mod.exports.default as { $type?: string; $args?: unknown[]; plugins?: { $type?: string; $ast?: Node } } | undefined;
    if (!exported) return unsupported;
    let options: NonNullable<typeof exported> | undefined;
    if (exported.$type === 'object') options = exported;
    else if (exported.$type === 'function-call') {
      const first = exported.$args?.[0] as typeof exported | undefined;
      if (first && first.$type === 'object') options = first;
    }
    const plugins = options?.plugins;
    const array = plugins?.$ast as ArrayNode | undefined;
    if (!plugins || plugins.$type !== 'array' || !array || array.type !== 'ArrayExpression') return unsupported;

    // Installed = the plugins array already calls our import, or a codeframe plugin imported by path (e.g. local development).
    const own = mod.imports.$items.find((i) => i.from === pluginSource);
    const called = array.elements.flatMap((e) => (e && e.type === 'CallExpression' && (e as CallNode).callee.type === 'Identifier' ? [(e as CallNode).callee.name!] : []));
    if (called.some((n) => n === own?.local || /codeframe/i.test(n))) return { ok: false, reason: 'alreadyInstalled' };

    const eol = '\n';
    const body = (mod.$ast as { body: Node[] }).body;
    const local = own?.local ?? (takenNames(body).has('codeframe') ? 'codeframePlugin' : 'codeframe');
    const lastImport = [...body].reverse().find((n) => n.type === 'ImportDeclaration');
    const semi = lastImport && source[lastImport.end! - 1] !== ';' ? '' : ';';
    const importLine = `import ${local} from '${pluginSource}'${semi}`;
    const inserts: { at: number; text: string }[] = [];
    if (!own) inserts.push(lastImport ? { at: lastImport.end!, text: `${eol}${importLine}` } : { at: 0, text: `${importLine}${eol}` });

    const last = array.elements[array.elements.length - 1];
    if (!last) inserts.push({ at: array.end! - 1, text: `${local}()` });
    else {
      const lineStart = source.lastIndexOf('\n', last.start! - 1) + 1;
      const multiline = source.slice(array.start!, last.start!).includes('\n');
      const indent = /^[ \t]*/.exec(source.slice(lineStart))![0];
      inserts.push({ at: last.end!, text: multiline ? `,${eol}${indent}${local}()` : `, ${local}()` });
    }
    if (inserts.some((i) => !Number.isInteger(i.at)) || source[array.start!] !== '[') return unsupported;

    let text = source;
    for (const { at, text: add } of inserts.sort((x, y) => y.at - x.at)) text = text.slice(0, at) + add + text.slice(at);
    return { ok: true, text: crlf ? text.replace(/\n/g, '\r\n') : text };
  } catch {
    return unsupported;
  }
}

/** `<manager> add -D <pkg>` for the manager whose lockfile exists at the root (npm when none). */
export function installCommand(exists: (name: string) => boolean, pkg: string): string {
  if (exists('pnpm-lock.yaml')) return `pnpm add -D ${pkg}`;
  if (exists('yarn.lock')) return `yarn add -D ${pkg}`;
  if (exists('bun.lockb') || exists('bun.lock')) return `bun add -d ${pkg}`;
  return `npm install -D ${pkg}`;
}

/** Names declared at the top level (imports, variables, functions, classes). */
function takenNames(body: Node[]): Set<string> {
  const names = new Set<string>();
  for (const n of body as unknown as { type: string; specifiers?: { local: { name: string } }[]; declarations?: { id: { name?: string } }[]; id?: { name: string } }[]) {
    for (const sp of n.specifiers ?? []) names.add(sp.local.name);
    for (const d of n.declarations ?? []) if (d.id.name) names.add(d.id.name);
    if (n.id) names.add(n.id.name);
  }
  return names;
}
