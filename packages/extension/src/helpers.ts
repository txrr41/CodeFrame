import { detectBem, detectStrategy, type StyleContext, type StyleStrategy } from '@codeframe/edit-engine';
import { INSERT_TAGS, STYLE_PROPS, type EditOp, type InsertNode, type InsertTag, type Placement, type WrapLayout, type PseudoState, type StatusItem, type StyleProp, type StatusLevel, type WebviewToExt } from '@codeframe/core';

/** Pure helpers for the VS Code glue (no `vscode` import, unit tested). */

const RANK: Record<StatusLevel, number> = { off: 0, ok: 1, warn: 2, error: 3 };

/** Worst level among the items. `off` (unknown / not applicable) ranks below `ok`. */
export function worstLevel(items: StatusItem[]): StatusLevel {
  return items.reduce<StatusLevel>((worst, i) => (RANK[i.level] > RANK[worst] ? i.level : worst), 'off');
}

/** Same rule as the webview: any `pt*` tag is pt-BR, everything else is en. */
export function normalizeLocale(language: string): 'pt-BR' | 'en' {
  return /^pt($|[-_])/i.test(language) ? 'pt-BR' : 'en';
}

/** Unique origins of the given URLs, in order; invalid URLs are dropped. */
export function frameOrigins(urls: string[]): string[] {
  const out: string[] = [];
  for (const u of urls) {
    try {
      const o = new URL(u).origin;
      if (o !== 'null' && !out.includes(o)) out.push(o);
    } catch {
      /* not a URL */
    }
  }
  return out;
}

export function buildCsp(o: { cspSource: string; nonce: string; frameSources: string[] }): string {
  const parts = [
    "default-src 'none'",
    `script-src 'nonce-${o.nonce}'`,
    `style-src ${o.cspSource}`,
    `img-src ${o.cspSource}`,
    `font-src ${o.cspSource}`,
  ];
  if (o.frameSources.length > 0) parts.push(`frame-src ${o.frameSources.join(' ')}`);
  return parts.join('; ');
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');

/**
 * Turns the built webview `index.html` into the panel HTML: CSP meta, nonce on the script, asset URLs from `asWebviewUri`.
 * Vite's `crossorigin` attributes are dropped: webview resources are same-origin and need no CORS request.
 */
export function renderWebviewHtml(
  template: string,
  o: { scriptUri: string; styleUri: string; nonce: string; csp: string; lang: string },
): string {
  return template
    .replace(/<html([^>]*?)\slang="[^"]*"/, `<html$1 lang="${escapeAttr(o.lang)}"`)
    .replace(/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${escapeAttr(o.csp)}">`)
    .replace(/<script[^>]*\ssrc="\.\/assets\/index\.js"[^>]*>/, `<script type="module" nonce="${escapeAttr(o.nonce)}" src="${escapeAttr(o.scriptUri)}">`)
    .replace(/<link[^>]*\shref="\.\/assets\/index\.css"[^>]*>/, `<link rel="stylesheet" href="${escapeAttr(o.styleUri)}">`);
}

/**
 * Absolute path (with `/`) of `rel` inside `root`, or null when `rel` is absolute or escapes the root.
 * Keeps the drive letter as given.
 */
export function resolveInside(root: string, rel: string): string | null {
  const r = rel.replace(/\\/g, '/');
  if (r.startsWith('/') || /^[a-zA-Z]:/.test(r)) return null;
  const parts: string[] = [];
  for (const seg of r.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  if (parts.length === 0) return null;
  return `${root.replace(/\\/g, '/').replace(/\/+$/, '')}/${parts.join('/')}`;
}

/** Directory of the least nested path (used to pick the project root among `vite.config.*` files). */
export function shallowestDir(paths: string[]): string | null {
  if (paths.length === 0) return null;
  const norm = paths.map((p) => p.replace(/\\/g, '/'));
  const best = norm.reduce((a, b) => (b.split('/').length < a.split('/').length ? b : a));
  return best.slice(0, best.lastIndexOf('/')) || '/';
}

export function debounce(fn: () => void, ms: number): { call(): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    call() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        fn();
      }, ms);
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
  };
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const BARE = new Set(['ready', 'runDev', 'installPlugin', 'applySessionFix', 'openSettings', 'treeChanged', 'undo', 'redo']);
const STYLE_SET = new Set<string>(STYLE_PROPS);
const STATES = new Set(['hover', 'focus', 'active']);
const PLACEMENTS = new Set<string>(['before', 'after', 'inside']);
const LAYOUTS = new Set<string>(['flex-row', 'flex-column', 'grid']);
const TAGS = new Set<string>(INSERT_TAGS);
const isPlacement = (v: unknown): v is Placement => isStr(v) && PLACEMENTS.has(v);
const isIdentifier = (v: unknown): v is string => isStr(v) && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(v);

/** Relative `/`-separated path of safe segments ending in `.vue`; it ends up inside an `import '...'`. */
export function isSafeVuePath(v: unknown): v is string {
  if (!isStr(v) || !v.endsWith('.vue')) return false;
  return v.split('/').every((seg) => /^[A-Za-z0-9_@.-]+$/.test(seg) && seg !== '.' && seg !== '..');
}

function parseInsertNode(raw: unknown): InsertNode | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const n = raw as Record<string, unknown>;
  if (n.type === 'element') {
    if (!isStr(n.tag) || !TAGS.has(n.tag)) return null;
    const text = n.text ?? null;
    return text === null || isStr(text) ? { type: 'element', tag: n.tag as InsertTag, text } : null;
  }
  if (n.type === 'component') {
    if (!isStr(n.name)) return null;
    const file = n.file ?? null;
    // A project component becomes `import Name from '...'`, so its name must be a JS identifier;
    // a library tag (no file, no import) may be kebab-case, like `v-btn`.
    if (file === null) return /^[A-Za-z][A-Za-z0-9-]*$/.test(n.name) ? { type: 'component', name: n.name, file } : null;
    return isIdentifier(n.name) && isSafeVuePath(file) ? { type: 'component', name: n.name, file } : null;
  }
  return null;
}
/** Ids, class names and prop names: non-empty, no whitespace, no quotes. */
const isToken = (v: unknown): v is string => isStr(v) && /^[^\s"'`]+$/.test(v);
/** Class names, as the engine takes them (Tailwind's `md:p-4`, `w-[10px]`, `content-['x']`): no whitespace, `"`, `<`, `>` or backtick. */
const isClassToken = (v: unknown): v is string => isStr(v) && /^[^\s"<>`]+$/.test(v);

/** Validates an edit op and rebuilds it with only the known fields; null when malformed. */
export function parseEditOp(raw: unknown): EditOp | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (!isToken(o.id)) return null;
  const id = o.id;
  switch (o.kind) {
    case 'setText':
      return isStr(o.text) ? { kind: 'setText', id, text: o.text } : null;
    case 'setProp': {
      const v = o.value;
      const okValue = v === null || isStr(v) || isNum(v) || typeof v === 'boolean';
      return isToken(o.name) && okValue ? { kind: 'setProp', id, name: o.name, value: v as string | number | boolean | null } : null;
    }
    case 'addClass':
    case 'removeClass':
      return isClassToken(o.className) ? { kind: o.kind, id, className: o.className } : null;
    case 'setStyle': {
      if (!isStr(o.property) || !STYLE_SET.has(o.property)) return null;
      if (!(o.value === null || isStr(o.value))) return null;
      // `state` is always sent (null when none); a missing one is treated as null to be safe.
      const state = o.state ?? null;
      if (!(state === null || (isStr(state) && STATES.has(state)))) return null;
      return { kind: 'setStyle', id, property: o.property as StyleProp, value: o.value, state: state as PseudoState | null };
    }
    case 'delete':
    case 'duplicate':
    case 'unwrap':
      return { kind: o.kind, id };
    case 'move':
      return isToken(o.refId) && isPlacement(o.position) ? { kind: 'move', id, refId: o.refId, position: o.position } : null;
    case 'insert': {
      const node = parseInsertNode(o.node);
      return isPlacement(o.position) && node ? { kind: 'insert', id, position: o.position, node } : null;
    }
    case 'wrap':
      return isStr(o.layout) && LAYOUTS.has(o.layout) ? { kind: 'wrap', id, layout: o.layout as WrapLayout } : null;
    case 'removeImport':
      return isIdentifier(o.name) ? { kind: 'removeImport', id, name: o.name } : null;
    default:
      return null;
  }
}

/** Validates a message from the webview; anything unknown or malformed is null. */
export function parseWebviewMessage(raw: unknown): WebviewToExt | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (!isStr(m.type)) return null;
  if (BARE.has(m.type)) return { type: m.type } as WebviewToExt;
  switch (m.type) {
    case 'openInEditor':
      return isStr(m.file) && isNum(m.line) && isNum(m.column) ? { type: 'openInEditor', file: m.file, line: m.line, column: m.column } : null;
    case 'copyPath':
      return isStr(m.file) && isNum(m.line) ? { type: 'copyPath', file: m.file, line: m.line } : null;
    case 'requestSnippet':
      return isStr(m.id) ? { type: 'requestSnippet', id: m.id } : null;
    case 'describe':
      return isStr(m.id) ? { type: 'describe', id: m.id } : null;
    case 'edit': {
      const op = parseEditOp(m.op);
      return isNum(m.requestId) && op ? { type: 'edit', requestId: m.requestId, op } : null;
    }
    default:
      return null;
  }
}

/**
 * The `requestId` of an `edit` message whose op fails validation (null for anything else): the panel
 * still answers it with `editResult` (`unsupported`), so the webview never waits forever.
 */
export function malformedEditRequestId(raw: unknown): number | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (m.type !== 'edit' || !isNum(m.requestId)) return null;
  return parseEditOp(m.op) ? null : m.requestId;
}

/**
 * Style context of the project: the strategy comes from `package.json` / `codeframe.config.json`, read once
 * until `reset()`; `bem` comes from each sample (the file being edited), never from the first one.
 */
export function createStyleContext(readInputs: () => { packageJson: string | null; config: string | null }): {
  get(sample: string): StyleContext;
  reset(): void;
} {
  let strategy: StyleStrategy | null = null;
  return {
    get: (sample) => ({ strategy: (strategy ??= detectStrategy(readInputs())), bem: detectBem(sample) }),
    reset: () => {
      strategy = null;
    },
  };
}
