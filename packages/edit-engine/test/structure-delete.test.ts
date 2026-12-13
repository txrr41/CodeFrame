import { describe, expect, it } from 'vitest';
import type { EditOp, SourceEntry } from '@codeframe/core';
import { applyEdit, type EditResult } from '../src/index.js';

const e = (line: number, column: number, tag: string) =>
  ({ id: 'x', file: 'src/A.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
const ctx = { strategy: 'scoped', bem: false } as const;
const run = (src: string, entry: SourceEntry, op: EditOp): EditResult => applyEdit(src, entry, op, ctx, 'A');
const del: EditOp = { kind: 'delete', id: 'x' };
const dup: EditOp = { kind: 'duplicate', id: 'x' };
const T = (body: string, eol = '\n') => `<template>${eol}${body}${eol}</template>${eol}`;

describe('delete', () => {
  it('deletes a whole line', () => {
    const src = '<template>\n<main>\n  <h1>Oi</h1>\n  <p>x</p>\n</main>\n</template>\n';
    const r = run(src, e(3, 3, 'h1'), del);
    expect(r).toMatchObject({ ok: true, text: '<template>\n<main>\n  <p>x</p>\n</main>\n</template>\n' });
    if (r.ok) expect(r.text.slice(r.select!, r.select! + 5)).toBe('<main');
  });
  it('deletes inline', () => {
    const r = run(T('  <p>a <b>x</b> c</p>'), e(2, 8, 'b'), del);
    expect(r).toMatchObject({ ok: true, text: T('  <p>a  c</p>') });
  });
  it('keeps CRLF', () => {
    const src = '<template>\r\n  <main>\r\n    <h1>Oi</h1>\r\n    <p>x</p>\r\n  </main>\r\n</template>\r\n';
    expect(run(src, e(3, 5, 'h1'), del)).toMatchObject({ ok: true, text: '<template>\r\n  <main>\r\n    <p>x</p>\r\n  </main>\r\n</template>\r\n' });
  });
  it('keeps v-if chains whole', () => {
    const src = T('  <p v-if="a">1</p>\n  <p v-else>2</p>');
    for (const entry of [e(2, 3, 'p'), e(3, 3, 'p')])
      for (const op of [del, dup]) expect(run(src, entry, op)).toEqual({ ok: false, reason: 'unsupported', detail: 'ifChain' });
    expect(run(T('  <p v-if="a">1</p>\n  <p>2</p>'), e(2, 3, 'p'), del)).toMatchObject({ ok: true });
  });
  it('reports an unused import', () => {
    const script = '<script setup>\nimport PageHeader from "./PageHeader.vue";\n</script>\n';
    const src = script + T('  <PageHeader title="x" />');
    const r = run(src, e(5, 3, 'PageHeader'), del);
    expect(r).toMatchObject({ ok: true, unusedImport: 'PageHeader' });
    if (r.ok) expect(r.text).toContain('import PageHeader');
    const two = script + T('  <PageHeader title="x" />\n  <page-header />');
    const r2 = run(two, e(5, 3, 'PageHeader'), del);
    expect(r2.ok && r2.unusedImport).toBeFalsy();
  });
});

describe('duplicate', () => {
  it('duplicates below with the same indent', () => {
    const src = '<template>\n<main>\n  <h1>Oi</h1>\n</main>\n</template>\n';
    const r = run(src, e(3, 3, 'h1'), dup);
    expect(r).toMatchObject({ ok: true, text: '<template>\n<main>\n  <h1>Oi</h1>\n  <h1>Oi</h1>\n</main>\n</template>\n' });
    if (r.ok) expect(r.select).toBe(r.text.indexOf('<h1>', r.text.indexOf('<h1>') + 1));
  });
  it('duplicates inline with a space', () => {
    expect(run(T('  <p>a <b>x</b> c</p>'), e(2, 8, 'b'), dup)).toMatchObject({ ok: true, text: T('  <p>a <b>x</b> <b>x</b> c</p>') });
  });
});

describe('removeImport', () => {
  const src = '<script setup>\nimport PageHeader from "./PageHeader.vue";\nimport Other from "./Other.vue";\n</script>\n' + T('  <Other />');
  it('removes only that import', () => {
    expect(run(src, e(2, 3, 'x'), { kind: 'removeImport', id: 'x', name: 'PageHeader' })).toMatchObject({
      ok: true,
      text: '<script setup>\nimport Other from "./Other.vue";\n</script>\n' + T('  <Other />'),
    });
  });
  it('refuses while the component is still used', () => {
    expect(run(src, e(2, 3, 'x'), { kind: 'removeImport', id: 'x', name: 'Other' })).toEqual({ ok: false, reason: 'unsupported', detail: 'inUse' });
  });
  it('reports notFound', () => expect(run(src, e(2, 3, 'x'), { kind: 'removeImport', id: 'x', name: 'Nope' })).toEqual({ ok: false, reason: 'notFound', detail: null }));
});
