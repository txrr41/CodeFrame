import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StatusItem } from '@codeframe/core';
import { buildCsp, debounce, frameOrigins, malformedEditRequestId, normalizeLocale, parseWebviewMessage, renderWebviewHtml, resolveInside, shallowestDir, worstLevel } from '../src/helpers.js';

const at = (level: StatusItem['level']): StatusItem => ({ id: 'git', level, labelKey: 'l', detailKey: 'd' });

describe('worstLevel', () => {
  it('error beats warn beats ok beats off', () => {
    expect(worstLevel([at('ok'), at('error'), at('warn')])).toBe('error');
    expect(worstLevel([at('ok'), at('warn'), at('off')])).toBe('warn');
    expect(worstLevel([at('off'), at('ok')])).toBe('ok');
    expect(worstLevel([at('off')])).toBe('off');
    expect(worstLevel([])).toBe('off');
  });
});

describe('normalizeLocale', () => {
  it('maps any pt tag to pt-BR and the rest to en', () => {
    expect(normalizeLocale('pt-br')).toBe('pt-BR');
    expect(normalizeLocale('pt')).toBe('pt-BR');
    expect(normalizeLocale('en-US')).toBe('en');
    expect(normalizeLocale('de')).toBe('en');
  });
});

describe('frameOrigins / buildCsp', () => {
  it('keeps unique valid origins only', () => {
    expect(frameOrigins(['http://localhost:5173/', 'http://localhost:5173/x', 'https://abc.app.github.dev/', 'not a url'])).toEqual([
      'http://localhost:5173',
      'https://abc.app.github.dev',
    ]);
  });
  it('locks everything down except the nonce, the resource root and the frame origins', () => {
    const csp = buildCsp({ cspSource: 'https://res.vscode', nonce: 'N1', frameSources: ['http://localhost:8000', 'http://localhost:5173'] });
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'nonce-N1'");
    expect(csp).toContain('style-src https://res.vscode');
    expect(csp).toContain('img-src https://res.vscode');
    expect(csp).toContain('font-src https://res.vscode');
    expect(csp).toContain('frame-src http://localhost:8000 http://localhost:5173');
    expect(csp).not.toContain('unsafe');
  });
  it('omits frame-src when there is nothing to frame', () => {
    expect(buildCsp({ cspSource: 's', nonce: 'n', frameSources: [] })).not.toContain('frame-src');
  });
});

describe('renderWebviewHtml', () => {
  const template = [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="UTF-8" />',
    '    <title>Codeframe</title>',
    '    <script type="module" crossorigin src="./assets/index.js"></script>',
    '    <link rel="stylesheet" crossorigin href="./assets/index.css">',
    '  </head>',
    '  <body><div id="app"></div></body>',
    '</html>',
  ].join('\n');
  const html = renderWebviewHtml(template, { scriptUri: 'https://res/index.js', styleUri: 'https://res/index.css', nonce: 'N1', csp: "default-src 'none'", lang: 'pt-BR' });

  it('rewrites the asset urls and adds the nonce to the script', () => {
    expect(html).toContain('<script type="module" nonce="N1" src="https://res/index.js"></script>');
    expect(html).toContain('<link rel="stylesheet" href="https://res/index.css">');
    expect(html).not.toContain('crossorigin');
    expect(html).toContain('href="https://res/index.css"');
    expect(html).not.toContain('./assets/');
  });
  it('injects the CSP meta first in head and sets the lang', () => {
    expect(html).toMatch(/<head>\s*<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;">/);
    expect(html).toContain('<html lang="pt-BR">');
  });
});

describe('resolveInside', () => {
  it('joins relative paths inside the root', () => {
    expect(resolveInside('/work/app', 'src/App.vue')).toBe('/work/app/src/App.vue');
    expect(resolveInside('C:\\work\\app\\', 'src/./a/../App.vue')).toBe('C:/work/app/src/App.vue');
  });
  it('rejects escapes and absolute paths', () => {
    expect(resolveInside('/work/app', '../x')).toBeNull();
    expect(resolveInside('/work/app', 'src/../../x')).toBeNull();
    expect(resolveInside('/work/app', '/etc/passwd')).toBeNull();
    expect(resolveInside('/work/app', 'C:/x')).toBeNull();
  });
});

describe('shallowestDir', () => {
  it('picks the directory of the least nested file', () => {
    expect(shallowestDir(['/w/packages/a/vite.config.ts', '/w/vite.config.js'])).toBe('/w');
    expect(shallowestDir([])).toBeNull();
  });
});

describe('debounce', () => {
  afterEach(() => vi.useRealTimers());
  it('runs once after the quiet period and can be cancelled', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 300);
    d.call();
    vi.advanceTimersByTime(200);
    d.call();
    vi.advanceTimersByTime(299);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    d.call();
    d.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('parseWebviewMessage', () => {
  it('accepts the known messages with the right field types', () => {
    expect(parseWebviewMessage({ type: 'ready' })).toEqual({ type: 'ready' });
    expect(parseWebviewMessage({ type: 'openInEditor', file: 'a.vue', line: 3, column: 2 })).toEqual({ type: 'openInEditor', file: 'a.vue', line: 3, column: 2 });
    expect(parseWebviewMessage({ type: 'copyPath', file: 'a.vue', line: 3 })).toEqual({ type: 'copyPath', file: 'a.vue', line: 3 });
    expect(parseWebviewMessage({ type: 'requestSnippet', id: 'abc1234' })).toEqual({ type: 'requestSnippet', id: 'abc1234' });
    for (const type of ['runDev', 'installPlugin', 'applySessionFix', 'openSettings', 'treeChanged']) expect(parseWebviewMessage({ type })).toEqual({ type });
  });
  it('rejects anything else', () => {
    expect(parseWebviewMessage(null)).toBeNull();
    expect(parseWebviewMessage('ready')).toBeNull();
    expect(parseWebviewMessage({ type: 'rm -rf' })).toBeNull();
    expect(parseWebviewMessage({ type: 'openInEditor', file: 1, line: 3, column: 2 })).toBeNull();
    expect(parseWebviewMessage({ type: 'copyPath', file: 'a', line: '3' })).toBeNull();
    expect(parseWebviewMessage({ type: 'requestSnippet' })).toBeNull();
  });
});

describe('parseWebviewMessage insert', () => {
  const msg = (op: Record<string, unknown>) => parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'insert', id: 'x', position: 'inside', ...op } });
  it('accepts element and component nodes', () => {
    expect(msg({ node: { type: 'element', tag: 'div', text: null } })).not.toBeNull();
    expect(msg({ node: { type: 'component', name: 'MyCard', file: 'src/My.vue' } })).not.toBeNull();
    expect(msg({ node: { type: 'component', name: 'VBtn', file: null } })).not.toBeNull();
    expect(msg({ node: { type: 'component', name: 'v-btn', file: null } })).not.toBeNull();
  });
  it('a project component needs a JS identifier as name (it becomes an import)', () => {
    expect(msg({ node: { type: 'component', name: 'My-Card', file: 'src/My-Card.vue' } })).toBeNull();
    expect(msg({ node: { type: 'component', name: 'my-card', file: 'src/my-card.vue' } })).toBeNull();
    expect(msg({ node: { type: 'component', name: '_Base', file: 'src/_Base.vue' } })).not.toBeNull();
  });
  it('rejects bad position, tag and file', () => {
    expect(msg({ position: 'middle', node: { type: 'element', tag: 'div', text: null } })).toBeNull();
    expect(msg({ node: { type: 'element', tag: 'script', text: null } })).toBeNull();
    expect(msg({ node: { type: 'component', name: 'A', file: '../x.js' } })).toBeNull();
    expect(msg({ node: { type: 'component', name: '1A', file: null } })).toBeNull();
  });
  it('validates the other structure kinds', () => {
    const p = (op: Record<string, unknown>) => parseWebviewMessage({ type: 'edit', requestId: 1, op: { id: 'x', ...op } });
    expect(p({ kind: 'delete' })).not.toBeNull();
    expect(p({ kind: 'move', refId: 'y', position: 'before' })).not.toBeNull();
    expect(p({ kind: 'move', refId: 'y', position: 'x' })).toBeNull();
    expect(p({ kind: 'wrap', layout: 'grid' })).not.toBeNull();
    expect(p({ kind: 'wrap', layout: 'table' })).toBeNull();
    expect(p({ kind: 'removeImport', name: 'Foo' })).not.toBeNull();
    expect(p({ kind: 'removeImport', name: 'a b' })).toBeNull();
  });
});

describe('insert node.file safety', () => {
  const withFile = (file: unknown) => parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'insert', id: 'x', position: 'inside', node: { type: 'component', name: 'A', file } } });
  it('rejects unsafe paths', () => {
    for (const f of ["a'; evil(); //.vue", '../x.vue', 'src/../x.vue', '/abs/x.vue', 'C:/x.vue', 'src\\x.vue', 'src/my file.vue', 'src/x\n.vue', './x.vue']) expect(withFile(f), f).toBeNull();
  });
  it('accepts a relative path and null', () => {
    expect(withFile('src/components/BaseButton.vue')).not.toBeNull();
    expect(withFile(null)).not.toBeNull();
  });
});

describe('malformedEditRequestId', () => {
  it('is the requestId of an edit whose op fails validation, so it still gets an answer', () => {
    const bad = { type: 'edit', requestId: 7, op: { kind: 'insert', id: 'x', position: 'inside', node: { type: 'component', name: 'My-Card', file: 'src/My-Card.vue' } } };
    expect(parseWebviewMessage(bad)).toBeNull();
    expect(malformedEditRequestId(bad)).toBe(7);
    expect(malformedEditRequestId({ type: 'edit', requestId: 3, op: null })).toBe(3);
  });
  it('is null for a valid edit, a non-numeric requestId or another message', () => {
    expect(malformedEditRequestId({ type: 'edit', requestId: 1, op: { kind: 'delete', id: 'x' } })).toBeNull();
    expect(malformedEditRequestId({ type: 'edit', requestId: 'a', op: null })).toBeNull();
    expect(malformedEditRequestId({ type: 'edit', requestId: Infinity, op: null })).toBeNull();
    expect(malformedEditRequestId({ type: 'describe', requestId: 1 })).toBeNull();
    expect(malformedEditRequestId(null)).toBeNull();
  });
});
