import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { SourceEntry } from '@codeframe/core';
import { applyEdit, scopeTargets } from '../src/index.js';

const ent = (id: string, file: string, tag: string, kind: 'element' | 'component' = 'element', line = 2, column = 3) =>
  ({ id, file, line, column, tag, kind, inFor: false, inIf: false, inSlot: false }) as SourceEntry;

const uses = (n: number, tag: string) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`u${i}`, ent(`u${i}`, 'src/pages/Home.vue', tag, 'component')]));

describe('scopeTargets', () => {
  it('component root: instance + component', () => {
    const entries = { root: ent('root', 'src/components/BaseButton.vue', 'button'), ...uses(7, 'BaseButton') };
    expect(scopeTargets({ ownId: 'root', useIds: ['u0'] }, entries)).toEqual([
      { scope: 'instance', id: 'u0', file: 'src/pages/Home.vue', usages: 1 },
      { scope: 'component', id: 'root', file: 'src/components/BaseButton.vue', usages: 7 },
    ]);
  });
  it('inner element of a component', () => {
    const entries = { el: ent('el', 'src/components/ProductCard.vue', 'h3'), ...uses(2, 'ProductCard'), k: ent('k', 'src/pages/A.vue', 'product-card', 'component') };
    expect(scopeTargets({ ownId: 'el', useIds: [] }, entries)).toEqual([{ scope: 'component', id: 'el', file: 'src/components/ProductCard.vue', usages: 3 }]);
  });
  it('page element', () => {
    const entries = { el: ent('el', 'src/pages/Home.vue', 'h1'), ...uses(2, 'ProductCard') };
    expect(scopeTargets({ ownId: 'el', useIds: [] }, entries)).toEqual([{ scope: 'component', id: 'el', file: 'src/pages/Home.vue', usages: 1 }]);
  });
  it('no ids', () => expect(scopeTargets({ useIds: [] }, {})).toEqual([]));
});

describe('applyEdit', () => {
  const src = '<template>\n  <h1 class="a">Oi</h1>\n</template>\n';
  const h1 = ent('x', 'src/A.vue', 'h1');
  it('dispatches node ops', () =>
    expect(applyEdit(src, h1, { kind: 'setText', id: 'x', text: 'Tchau' }, { strategy: 'scoped', bem: false }, 'A')).toEqual({
      ok: true,
      text: src.replace('Oi', 'Tchau'),
    }));
  it('dispatches styles', () => {
    const r = applyEdit(src, h1, { kind: 'setStyle', id: 'x', property: 'color', value: 'red', state: null }, { strategy: 'inline', bem: false }, 'A');
    expect(r).toMatchObject({ ok: true });
    expect((r as { text: string }).text).toContain('style=');
  });
});

describe('scope subpath purity (R1)', () => {
  const bad = /@vue\/compiler-sfc|magic-string|['"]node:/;
  const importsOf = (code: string) => code.match(/^\s*(?:import|export)[^;]*?from\s*['"][^'"]+['"]|^\s*import\s*['"][^'"]+['"]/gm) ?? [];
  it('source imports only types from core', () => {
    const code = readFileSync(new URL('../src/scope.ts', import.meta.url), 'utf8');
    for (const i of importsOf(code)) expect(i).toMatch(/^\s*import type\b/);
    expect(code).not.toMatch(bad);
  });
  it('built scope.js has no heavy imports', () => {
    const url = new URL('../dist/scope.js', import.meta.url);
    expect(existsSync(url), 'dist/scope.js missing: run npm run build -w @codeframe/edit-engine').toBe(true);
    const code = readFileSync(url, 'utf8');
    expect(importsOf(code)).toEqual([]);
    expect(code).not.toMatch(bad);
  });
  it('package exports ./scope', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(pkg.exports['./scope']).toEqual({ types: './dist/scope.d.ts', default: './dist/scope.js' });
    expect(pkg.exports['.']).toEqual({ types: './dist/index.d.ts', default: './dist/index.js' });
  });
});
