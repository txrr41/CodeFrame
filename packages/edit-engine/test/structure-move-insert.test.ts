import { describe, expect, it } from 'vitest';
import type { EditOp, SourceEntry } from '@codeframe/core';
import { applyEdit, type EditResult } from '../src/index.js';

const e = (line: number, column: number, tag: string, file = 'src/App.vue') =>
  ({ id: 'x', file, line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
const ctx = { strategy: 'scoped', bem: false } as const;
const T = (body: string, eol = '\n') => `<template>${eol}${body}${eol}</template>${eol}`;
const move = (src: string, node: SourceEntry, ref: SourceEntry | null, position: 'before' | 'after' | 'inside'): EditResult =>
  applyEdit(src, node, { kind: 'move', id: 'x', refId: 'y', position }, ctx, 'App', ref);
const ins = (src: string, ref: SourceEntry, position: 'before' | 'after' | 'inside', node: Extract<EditOp, { kind: 'insert' }>['node']): EditResult =>
  applyEdit(src, ref, { kind: 'insert', id: 'x', position, node }, ctx, 'App');
const sel = (r: EditResult, n = 3) => (r.ok ? r.text.slice(r.select!, r.select! + n) : '');

const MAIN = T('  <main>\n    <h1>T</h1>\n    <p>x</p>\n    <ul>\n      <li>a</li>\n    </ul>\n  </main>');

describe('move', () => {
  it('moves after a sibling', () => {
    const r = move(MAIN, e(3, 5, 'h1'), e(5, 5, 'ul'), 'after');
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <p>x</p>\n    <ul>\n      <li>a</li>\n    </ul>\n    <h1>T</h1>\n  </main>') });
    expect(sel(r, 3)).toBe('<h1');
  });
  it('moves before a sibling', () => {
    const r = move(MAIN, e(5, 5, 'ul'), e(3, 5, 'h1'), 'before');
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <ul>\n      <li>a</li>\n    </ul>\n    <h1>T</h1>\n    <p>x</p>\n  </main>') });
    expect(sel(r, 3)).toBe('<ul');
  });
  it('moves inside a container', () => {
    const src = T('  <p>x</p>\n  <section>\n    <b>1</b>\n  </section>\n  <div/>');
    const r = move(src, e(2, 3, 'p'), e(3, 3, 'section'), 'inside');
    expect(r).toMatchObject({ ok: true, text: T('  <section>\n    <b>1</b>\n    <p>x</p>\n  </section>\n  <div/>') });
    expect(sel(r, 2)).toBe('<p');
    const r2 = move(src, e(2, 3, 'p'), e(6, 3, 'div'), 'inside');
    expect(r2).toMatchObject({ ok: true, text: T('  <section>\n    <b>1</b>\n  </section>\n  <div>\n    <p>x</p>\n  </div>') });
  });
  it('reindents with tabs and CRLF', () => {
    const src = '<template>\r\n\t<ul>\r\n\t\t<li>a</li>\r\n\t\t<li>b</li>\r\n\t</ul>\r\n\t<section>\r\n\t</section>\r\n</template>\r\n';
    const r = move(src, e(2, 2, 'ul'), e(6, 2, 'section'), 'inside');
    expect(r).toMatchObject({
      ok: true,
      text: '<template>\r\n\t<section>\r\n\t\t<ul>\r\n\t\t\t<li>a</li>\r\n\t\t\t<li>b</li>\r\n\t\t</ul>\r\n\t</section>\r\n</template>\r\n',
    });
    if (r.ok) expect(r.text.length - src.length).toBe(4);
  });
  it('refuses moving into itself', () => {
    const src = T('  <section>\n    <div>x</div>\n  </section>');
    expect(move(src, e(2, 3, 'section'), e(3, 5, 'div'), 'inside')).toEqual({ ok: false, reason: 'unsupported', detail: 'self' });
    expect(move(src, e(2, 3, 'section'), e(2, 3, 'section'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'self' });
  });
  it('refuses cross file, null ref and bad containers', () => {
    expect(move(MAIN, e(3, 5, 'h1'), e(4, 5, 'p', 'src/B.vue'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'crossFile' });
    expect(move(MAIN, e(3, 5, 'h1'), null, 'after')).toMatchObject({ ok: false, reason: 'notFound' });
    const src = T('  <p>x</p>\n  <img src="a">\n  <BaseButton />');
    expect(move(src, e(2, 3, 'p'), e(3, 3, 'img'), 'inside')).toEqual({ ok: false, reason: 'unsupported', detail: 'container' });
    expect(move(src, e(2, 3, 'p'), e(4, 3, 'BaseButton'), 'inside')).toEqual({ ok: false, reason: 'unsupported', detail: 'container' });
  });
  it('never splits a v-if chain', () => {
    const src = T('  <p v-if="a">1</p>\n  <p v-else>2</p>\n  <b>x</b>');
    expect(move(src, e(4, 3, 'b'), e(2, 3, 'p'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
    expect(move(src, e(4, 3, 'b'), e(3, 3, 'p'), 'before')).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
    expect(move(src, e(2, 3, 'p'), e(4, 3, 'b'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
  });
});

describe('insert', () => {
  it('never splits a v-if chain', () => {
    const src = T('  <p v-if="a">1</p>\n  <p v-else>2</p>');
    expect(ins(src, e(2, 3, 'p'), 'after', { type: 'element', tag: 'p', text: 'x' })).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
  });
  it('inserts an element', () => {
    const r = ins(MAIN, e(3, 5, 'h1'), 'after', { type: 'element', tag: 'p', text: 'Texto' });
    expect(r).toMatchObject({ ok: true, text: T('  <main>\n    <h1>T</h1>\n    <p>Texto</p>\n    <p>x</p>\n    <ul>\n      <li>a</li>\n    </ul>\n  </main>') });
    expect(sel(r, 2)).toBe('<p');
    const inside = ins(MAIN, e(2, 3, 'main'), 'inside', { type: 'element', tag: 'a', text: 'a < b' });
    expect(inside).toMatchObject({ ok: true });
    if (inside.ok) expect(inside.text).toContain('    </ul>\n    <a href="#">a &lt; b</a>\n  </main>');
    const b = ins(MAIN, e(3, 5, 'h1'), 'before', { type: 'element', tag: 'button', text: null });
    if (b.ok) expect(b.text).toContain('  <main>\n    <button type="button"></button>\n    <h1>');
    expect(sel(b, 7)).toBe('<button');
  });
  it('inserts inline when the reference shares its line', () => {
    const r = ins(T('  <p>a <b>x</b> c</p>'), e(2, 8, 'b'), 'after', { type: 'element', tag: 'span', text: 'y' });
    expect(r).toMatchObject({ ok: true, text: T('  <p>a <b>x</b> <span>y</span> c</p>') });
  });
  it('inserts a component and its import', () => {
    const node = { type: 'component', name: 'BaseButton', file: 'src/components/BaseButton.vue' } as const;
    const body = T('  <main>\n    <p>x</p>\n  </main>');
    const src = '<script setup>\nimport A from "./A.vue"\nconst a = 1\n</script>\n\n' + body;
    const r = ins(src, e(8, 5, 'p'), 'after', node);
    expect(r).toMatchObject({
      ok: true,
      text: '<script setup>\nimport A from "./A.vue"\nimport BaseButton from "./components/BaseButton.vue"\nconst a = 1\n</script>\n\n' + T('  <main>\n    <p>x</p>\n    <BaseButton />\n  </main>'),
    });
    expect(sel(r, 11)).toBe('<BaseButton');
    const has = '<script setup>\nimport BaseButton from "./components/BaseButton.vue"\n</script>\n' + body;
    const r2 = ins(has, e(6, 5, 'p'), 'after', node);
    expect(r2).toMatchObject({ ok: true });
    if (r2.ok) expect(r2.text.match(/import BaseButton/g)).toHaveLength(1);
    const taken = '<script setup>\nimport BaseButton from "./other/BaseButton.vue"\n</script>\n' + body;
    expect(ins(taken, e(6, 5, 'p'), 'after', node)).toEqual({ ok: false, reason: 'unsupported', detail: 'nameTaken' });
    const plain = '<script>\nexport default {}\n</script>\n' + body;
    expect(ins(plain, e(6, 5, 'p'), 'after', node)).toEqual({ ok: false, reason: 'unsupported', detail: 'noScriptSetup' });
    const none = ins(body, e(3, 5, 'p'), 'after', node);
    expect(none).toMatchObject({
      ok: true,
      text: "<script setup>\nimport BaseButton from './components/BaseButton.vue'\n</script>\n\n" + T('  <main>\n    <p>x</p>\n    <BaseButton />\n  </main>'),
    });
    expect(sel(none, 11)).toBe('<BaseButton');
    const first = '<script setup>\nconst a = 1\n</script>\n' + body;
    const r3 = ins(first, e(6, 5, 'p'), 'after', { ...node, file: 'src/pages/../components/BaseButton.vue' });
    expect(r3).toMatchObject({ ok: true });
  });
  it('computes relative specifiers', () => {
    const body = T('  <p>x</p>');
    const r = applyEdit('<script setup>\n</script>\n' + body, e(4, 3, 'p', 'src/pages/A.vue'), { kind: 'insert', id: 'x', position: 'after', node: { type: 'component', name: 'B', file: 'src/components/B.vue' } }, ctx, 'A');
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.text).toContain("import B from '../components/B.vue'");
  });
  it('refuses inserting a component into its own file', () => {
    const src = '<script setup>\n</script>\n' + MAIN;
    expect(ins(src, e(5, 5, 'h1'), 'after', { type: 'component', name: 'App', file: 'src/App.vue' })).toEqual({ ok: false, reason: 'unsupported', detail: 'selfComponent' });
  });
  it('inserts a library component without import', () => {
    const r = ins(MAIN, e(3, 5, 'h1'), 'after', { type: 'component', name: 'v-btn', file: null });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.text).toContain('    <v-btn />\n');
      expect(r.text).not.toContain('import');
    }
  });
});

describe('move across scopes', () => {
  const src = T('  <div>\n    <template v-if="ok">\n      <p>a</p>\n    </template>\n    <span>b</span>\n    <ul>\n      <li v-for="item in items">\n        <b>{{ item }}</b>\n      </li>\n    </ul>\n  </div>');
  it('does not carry an element into a <template v-if>', () => {
    expect(move(src, e(6, 5, 'span'), e(4, 7, 'p'), 'before')).toEqual({ ok: false, reason: 'unsupported', detail: 'scope' });
  });
  it('does not carry an element out of a <template v-if> or a v-for', () => {
    expect(move(src, e(4, 7, 'p'), e(6, 5, 'span'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'scope' });
    expect(move(src, e(9, 9, 'b'), e(6, 5, 'span'), 'after')).toEqual({ ok: false, reason: 'unsupported', detail: 'scope' });
  });
  it('still moves within one scope, and a v-for element itself', () => {
    expect(move(src, e(6, 5, 'span'), e(7, 5, 'ul'), 'after')).toMatchObject({ ok: true });
    expect(move(src, e(8, 7, 'li'), e(6, 5, 'span'), 'before')).toMatchObject({ ok: true });
  });
});
