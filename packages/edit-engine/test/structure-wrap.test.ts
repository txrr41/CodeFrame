import { describe, expect, it } from 'vitest';
import type { SourceEntry, WrapLayout } from '@codeframe/core';
import { applyEdit, type EditResult, type StyleContext } from '../src/index.js';

const e = (line: number, column: number, tag: string, kind: 'element' | 'component' = 'element') =>
  ({ id: 'x', file: 'src/App.vue', line, column, tag, kind, inFor: false, inIf: false, inSlot: false }) as SourceEntry;
const T = (body: string, eol = '\n') => `<template>${eol}${body}${eol}</template>${eol}`;
const wrap = (src: string, node: SourceEntry, layout: WrapLayout, strategy: StyleContext['strategy'] = 'scoped'): EditResult =>
  applyEdit(src, node, { kind: 'wrap', id: 'x', layout }, { strategy, bem: false }, 'App');
const unwrap = (src: string, node: SourceEntry): EditResult =>
  applyEdit(src, node, { kind: 'unwrap', id: 'x' }, { strategy: 'scoped', bem: false }, 'App');
const sel = (r: EditResult, n = 4) => (r.ok ? r.text.slice(r.select!, r.select! + n) : '');

describe('wrap', () => {
  it('wraps in a flex column', () => {
    const r = wrap(T('  <p>x</p>'), e(2, 3, 'p'), 'flex-column');
    expect(r).toMatchObject({
      ok: true,
      text: '<template>\n  <div class="app-div">\n    <p>x</p>\n  </div>\n</template>\n\n<style scoped>\n.app-div {\n  display: flex;\n  flex-direction: column;\n}\n</style>\n',
    });
    expect(sel(r)).toBe('<div');
    expect((r as { select: number }).select).toBe('<template>\n  '.length);
  });
  it('reindents a multi-line element and keeps CRLF and tabs', () => {
    const src = '<template>\r\n\t<section>\r\n\t\t<b>1</b>\r\n\t</section>\r\n</template>\r\n';
    const r = wrap(src, e(2, 2, 'section'), 'grid');
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.text.startsWith('<template>\r\n\t<div class="app-div">\r\n\t\t<section>\r\n\t\t\t<b>1</b>\r\n\t\t</section>\r\n\t</div>\r\n</template>\r\n')).toBe(true);
      expect(r.text).toContain('\r\n.app-div {\r\n  display: grid;\r\n}\r\n');
      expect(r.text.replace(/\r\n/g, '')).not.toContain('\n');
    }
  });
  it('wraps with utilities', () => {
    const r = wrap(T('  <p>x</p>'), e(2, 3, 'p'), 'flex-row', 'tailwind');
    expect(r).toMatchObject({ ok: true, text: T('  <div class="flex flex-row">\n    <p>x</p>\n  </div>') });
    expect(wrap(T('  <p>x</p>'), e(2, 3, 'p'), 'flex-column', 'vuetify')).toMatchObject({
      text: T('  <div class="d-flex flex-column">\n    <p>x</p>\n  </div>'),
    });
  });
  it('wraps inline when the element shares its line', () => {
    const r = wrap(T('  <p>a <b>x</b> c</p>'), e(2, 8, 'b'), 'grid', 'tailwind');
    expect(r).toMatchObject({ ok: true, text: T('  <p>a <div class="grid"><b>x</b></div> c</p>') });
    expect(sel(r)).toBe('<div');
  });
  it('refuses an if chain', () => {
    const src = T('  <p v-if="a">x</p>\n  <p v-else>y</p>');
    expect(wrap(src, e(2, 3, 'p'), 'grid')).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
  });
});

describe('unwrap', () => {
  it('unwraps keeping the children at the parent indent', () => {
    const src = T('  <main>\n    <div>\n      <h1>T</h1>\n      <p>x</p>\n    </div>\n  </main>');
    const r = unwrap(src, e(3, 5, 'div'));
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <h1>T</h1>\n    <p>x</p>\n  </main>') });
    expect(sel(r, 3)).toBe('<h1');
  });
  it('preserves tabs and CRLF', () => {
    const src = '<template>\r\n\t<div>\r\n\t\t<h1>T</h1>\r\n\t</div>\r\n</template>\r\n';
    expect(unwrap(src, e(2, 2, 'div'))).toMatchObject({ ok: true, text: '<template>\r\n\t<h1>T</h1>\r\n</template>\r\n' });
  });
  it('unwraps inline and selects the parent when there is no element child', () => {
    const r = unwrap(T('  <p>a <span><b>x</b></span> c</p>'), e(2, 8, 'span'));
    expect(r).toMatchObject({ ok: true, text: T('  <p>a <b>x</b> c</p>') });
    expect(sel(r, 2)).toBe('<b');
    const r2 = unwrap(T('  <p>\n    <span>t</span>\n  </p>'), e(3, 5, 'span'));
    expect(r2).toMatchObject({ ok: true, text: T('  <p>\n    t\n  </p>') });
    expect(sel(r2, 2)).toBe('<p');
  });
  it('refuses directives and components', () => {
    expect(unwrap(T('  <div v-if="a">\n    <p/>\n  </div>'), e(2, 3, 'div'))).toEqual({ ok: false, reason: 'unsupported', detail: 'directive' });
    expect(unwrap(T('  <BaseButton>\n    <p/>\n  </BaseButton>'), e(2, 3, 'BaseButton', 'component'))).toEqual({ ok: false, reason: 'unsupported', detail: 'component' });
  });
  it('refuses any behaviour it would drop (directives and attributes other than class/style)', () => {
    const refused = { ok: false, reason: 'unsupported', detail: 'directive' };
    for (const attrs of ['v-html="raw" @click="go"', '@click="go" class="box"', 'v-text="t"', 'v-model="m"', 'ref="r"', ':key="k"', 'id="main"', 'aria-label="x"', 'v-bind="attrs"', ':[name]="v"'])
      expect(unwrap(T(`  <div ${attrs}>\n    <p/>\n  </div>`), e(2, 3, 'div')), attrs).toEqual(refused);
  });
  it('allows class, style and their bindings', () => {
    const r = unwrap(T('  <main>\n    <div class="a" style="color: red" :class="c" :style="s" v-bind:class="d">\n      <p>x</p>\n    </div>\n  </main>'), e(3, 5, 'div'));
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <p>x</p>\n  </main>') });
  });
  it('refuses an element with nothing inside', () => {
    const empty = { ok: false, reason: 'unsupported', detail: 'empty' };
    expect(unwrap(T('  <div class="a"></div>'), e(2, 3, 'div'))).toEqual(empty);
    expect(unwrap(T('  <div>\n  </div>'), e(2, 3, 'div'))).toEqual(empty);
  });
  it('does not leave a whitespace-only line on the inline path', () => {
    const r = unwrap(T('  <main>\n    <div><p>a</p>\n    </div>\n  </main>'), e(3, 5, 'div'));
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <p>a</p>\n  </main>') });
    expect(sel(r, 3)).toBe('<p>');
    const r2 = unwrap(T('  <main>\r\n    <div>\r\n      <p>a</p></div>\r\n  </main>', '\r\n'), e(3, 5, 'div'));
    expect(r2).toMatchObject({ ok: true, text: T('  <main>\r\n      <p>a</p>\r\n  </main>', '\r\n') });
    expect(sel(r2, 3)).toBe('<p>');
  });
});

describe('wrap with the style block first', () => {
  it('wraps in a flex row when <style scoped> comes before <template>', () => {
    const src = '<style scoped>\n.a {\n  color: red;\n}\n</style>\n\n' + T('  <main>\n    <p>x</p>\n  </main>');
    const r = wrap(src, e(9, 5, 'p'), 'flex-row');
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.text).toContain('<div class="app-div">\n      <p>x</p>\n    </div>');
      expect(r.text).toMatch(/\.app-div \{\n  display: flex;\n  flex-direction: row;\n\}/);
      expect(sel(r)).toBe('<div');
    }
  });
});
