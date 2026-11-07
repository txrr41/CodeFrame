import { describe, expect, it } from 'vitest';
import type { EditOp, SourceEntry } from '@codeframe/core';
import { applyNodeOp, type EditResult } from '../src/index.js';

const e = (line: number, column: number, tag: string) =>
  ({ id: 'x', file: 'src/A.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
type Op = Exclude<EditOp, { kind: 'setStyle' }>;
const run = (src: string, entry: SourceEntry, op: Op): EditResult => applyNodeOp(src, entry, op);
const T = (body: string) => `<template>\n  ${body}\n</template>\n`;
const h1 = e(2, 3, 'h1');
const btn = e(2, 3, 'BaseButton');

describe('setText', () => {
  it('replaces static text', () => expect(run(T('<h1>Oi</h1>'), h1, { kind: 'setText', id: 'x', text: 'Tchau' })).toEqual({ ok: true, text: T('<h1>Tchau</h1>') }));
  it('refuses interpolation', () =>
    expect(run(T('<h1>{{ title }}</h1>'), h1, { kind: 'setText', id: 'x', text: 'a' })).toEqual({ ok: false, reason: 'dynamic', detail: 'title' }));
  it('refuses mixed', () => expect(run(T('<h1>a <b>x</b></h1>'), h1, { kind: 'setText', id: 'x', text: 'a' })).toMatchObject({ ok: false, reason: 'unsupported' }));
  it('escapes', () =>
    expect(run(T('<h1>Oi</h1>'), h1, { kind: 'setText', id: 'x', text: 'a < b & {{c' })).toEqual({ ok: true, text: T("<h1>a &lt; b &amp; {{ '{{' }}c</h1>") }));
  it('inserts into empty and self-closing', () => {
    expect(run(T('<h1></h1>'), h1, { kind: 'setText', id: 'x', text: 'A' })).toEqual({ ok: true, text: T('<h1>A</h1>') });
    expect(run(T('<h1 />'), h1, { kind: 'setText', id: 'x', text: 'A' })).toEqual({ ok: true, text: T('<h1>A</h1>') });
    expect(run(T('<h1/>'), h1, { kind: 'setText', id: 'x', text: 'A' })).toEqual({ ok: true, text: T('<h1>A</h1>') });
  });
});

describe('setProp', () => {
  const src = T('<BaseButton :size="2" disabled>Ok</BaseButton>');
  const p = (value: string | number | boolean | null, name = 'label'): Op => ({ kind: 'setProp', id: 'x', name, value });
  it('string', () => expect(run(src, btn, p('a"b'))).toEqual({ ok: true, text: T('<BaseButton :size="2" disabled label="a&quot;b">Ok</BaseButton>') }));
  it('number replaces', () => expect(run(src, btn, p(3, 'size'))).toEqual({ ok: true, text: T('<BaseButton :size="3" disabled>Ok</BaseButton>') }));
  it('true', () => expect(run(src, btn, p(true, 'size'))).toEqual({ ok: true, text: T('<BaseButton size disabled>Ok</BaseButton>') }));
  it('false', () => expect(run(src, btn, p(false, 'disabled'))).toEqual({ ok: true, text: T('<BaseButton :size="2" :disabled="false">Ok</BaseButton>') }));
  it('null removes bound and static', () => {
    expect(run(src, btn, p(null, 'size'))).toEqual({ ok: true, text: T('<BaseButton disabled>Ok</BaseButton>') });
    expect(run(src, btn, p(null, 'disabled'))).toEqual({ ok: true, text: T('<BaseButton :size="2">Ok</BaseButton>') });
  });
  it('dynamic', () =>
    expect(run(T('<BaseButton :to="route">Ok</BaseButton>'), btn, p('/a', 'to'))).toEqual({ ok: false, reason: 'dynamic', detail: 'route' }));
  it('adds to self-closing tag', () => expect(run(T('<BaseButton />'), btn, p('a'))).toEqual({ ok: true, text: T('<BaseButton label="a" />') }));
  it('adds on a new line when attributes are one per line', () => {
    const multi = '<template>\n  <BaseButton\n    :size="2"\n    disabled\n  >Ok</BaseButton>\n</template>\n';
    expect(run(multi, btn, p('a'))).toEqual({
      ok: true,
      text: '<template>\n  <BaseButton\n    :size="2"\n    disabled\n    label="a"\n  >Ok</BaseButton>\n</template>\n',
    });
  });
});

describe('classes', () => {
  const add = (className: string): Op => ({ kind: 'addClass', id: 'x', className });
  const rem = (className: string): Op => ({ kind: 'removeClass', id: 'x', className });
  it('creates class', () => expect(run(T('<h1>Oi</h1>'), h1, add('big'))).toEqual({ ok: true, text: T('<h1 class="big">Oi</h1>') }));
  it('appends and keeps :class', () =>
    expect(run(T('<h1 class="a" :class="x">Oi</h1>'), h1, add('b'))).toEqual({ ok: true, text: T('<h1 class="a b" :class="x">Oi</h1>') }));
  it('removing last class removes attribute', () =>
    expect(run(T('<h1 class="a" :class="x">Oi</h1>'), h1, rem('a'))).toEqual({ ok: true, text: T('<h1 :class="x">Oi</h1>') }));
  it('removes one of many', () => expect(run(T('<h1 class="a b">Oi</h1>'), h1, rem('a'))).toEqual({ ok: true, text: T('<h1 class="b">Oi</h1>') }));
  it('rejects invalid names', () => expect(run(T('<h1>Oi</h1>'), h1, add('1a b'))).toMatchObject({ ok: false, reason: 'unsupported' }));
  it('propagates locate failure', () => expect(run(T('<h1>Oi</h1>'), e(2, 3, 'h2'), add('a'))).toEqual({ ok: false, reason: 'stale', detail: null }));
});

describe('minimal patch', () => {
  it('keeps CRLF and tabs', () => {
    const src = '<template>\r\n\t<div>\r\n\t\t<h1 class="a">Oi</h1>\r\n\t</div>\r\n</template>\r\n';
    const r = run(src, e(3, 3, 'h1'), { kind: 'setText', id: 'x', text: 'Tchau' });
    expect(r).toEqual({ ok: true, text: src.replace('Oi', 'Tchau') });
    const r2 = run(src, e(3, 3, 'h1'), { kind: 'setProp', id: 'x', name: 'id', value: 'z' });
    expect(r2).toEqual({ ok: true, text: src.replace('class="a"', 'class="a" id="z"') });
  });
  it('changes only the edited span', () => {
    const src = T('<h1>Oi</h1>');
    const r = run(src, h1, { kind: 'addClass', id: 'x', className: 'big' }) as { ok: true; text: string };
    expect(r.text.length - src.length).toBe(' class="big"'.length);
  });
});

describe('fix round 1', () => {
  const st = (text: string): Op => ({ kind: 'setText', id: 'x', text });
  const add = (className: string): Op => ({ kind: 'addClass', id: 'x', className });
  const rem = (className: string): Op => ({ kind: 'removeClass', id: 'x', className });
  const p = (name: string, value: string | number | boolean | null): Op => ({ kind: 'setProp', id: 'x', name, value });
  it('setText keeps surrounding whitespace', () => {
    expect(run(T('<h1>\n    Oi\n  </h1>'), h1, st('Tchau'))).toEqual({ ok: true, text: T('<h1>\n    Tchau\n  </h1>') });
    expect(run(T('<h1>\n  </h1>'), h1, st('A'))).toEqual({ ok: true, text: T('<h1>A\n  </h1>') });
  });
  it('setText refuses a comment child', () => expect(run(T('<h1><!-- c -->Oi</h1>'), h1, st('A'))).toMatchObject({ ok: false, reason: 'unsupported' }));
  it('addClass keeps a multi-line list', () =>
    expect(run(T('<h1 class="a\n    b">Oi</h1>'), h1, add('c'))).toEqual({ ok: true, text: T('<h1 class="a\n    b c">Oi</h1>') }));
  it('addClass keeps extra spaces, single quotes and ignores duplicates', () => {
    expect(run(T("<h1 class='a   b'>Oi</h1>"), h1, add('c'))).toEqual({ ok: true, text: T("<h1 class='a   b c'>Oi</h1>") });
    expect(run(T('<h1 class="a  b">Oi</h1>'), h1, add('a'))).toEqual({ ok: true, text: T('<h1 class="a  b">Oi</h1>') });
    expect(run(T('<h1 class="">Oi</h1>'), h1, add('a'))).toEqual({ ok: true, text: T('<h1 class="a">Oi</h1>') });
  });
  it('removeClass removes only the token and one whitespace run', () => {
    expect(run(T('<h1 class="a\n    b\n    c">Oi</h1>'), h1, rem('b'))).toEqual({ ok: true, text: T('<h1 class="a\n    c">Oi</h1>') });
    expect(run(T('<h1 class="a\n    b\n    c">Oi</h1>'), h1, rem('c'))).toEqual({ ok: true, text: T('<h1 class="a\n    b">Oi</h1>') });
    expect(run(T('<h1 class="a   b  c">Oi</h1>'), h1, rem('a'))).toEqual({ ok: true, text: T('<h1 class="b  c">Oi</h1>') });
    expect(run(T("<h1 class='a b'>Oi</h1>"), h1, rem('b'))).toEqual({ ok: true, text: T("<h1 class='a'>Oi</h1>") });
  });
  it('removeClass removes duplicates', () => {
    expect(run(T('<h1 class="b a a">Oi</h1>'), h1, rem('a'))).toEqual({ ok: true, text: T('<h1 class="b">Oi</h1>') });
    expect(run(T('<h1 class="a a">Oi</h1>'), h1, rem('a'))).toEqual({ ok: true, text: T('<h1>Oi</h1>') });
  });
  it('matches camelCase and kebab-case, keeping the existing spelling', () =>
    expect(run(T('<BaseButton :my-prop="2">Ok</BaseButton>'), btn, p('myProp', 3))).toEqual({ ok: true, text: T('<BaseButton :my-prop="3">Ok</BaseButton>') }));
  it('refuses ambiguous or controlled props', () => {
    expect(run(T('<BaseButton size="2" :size="3">Ok</BaseButton>'), btn, p('size', 1))).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(run(T('<BaseButton v-model="x">Ok</BaseButton>'), btn, p('modelValue', 'a'))).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(run(T('<BaseButton v-model:open="x">Ok</BaseButton>'), btn, p('open', true))).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(run(T('<BaseButton @update:open="f">Ok</BaseButton>'), btn, p('open', true))).toMatchObject({ ok: false, reason: 'unsupported' });
  });
  it('rejects invalid prop names', () => expect(run(T('<h1>Oi</h1>'), h1, p('a b"', 'x'))).toMatchObject({ ok: false, reason: 'unsupported' }));
  it('null on a non-literal binding is refused as dynamic', () =>
    expect(run(T('<BaseButton :to="route">Ok</BaseButton>'), btn, p('to', null))).toEqual({ ok: false, reason: 'dynamic', detail: 'route' }));
});
