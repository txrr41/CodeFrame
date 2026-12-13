import { describe, expect, it } from 'vitest';
import type { EditOp, PseudoState, SourceEntry, StyleProp } from '@codeframe/core';
import { applyStyle, type EditResult, type StyleContext } from '../src/index.js';

const e = (line: number, column: number, tag: string) =>
  ({ id: 'x', file: 'src/MyCard.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
type StyleOp = Extract<EditOp, { kind: 'setStyle' }>;
const op = (property: StyleProp, value: string | null, state: PseudoState | null = null): StyleOp => ({ kind: 'setStyle', id: 'x', property, value, state });
const ctx = (strategy: StyleContext['strategy']): StyleContext => ({ strategy, bem: false });
const run = (src: string, o: StyleOp, c: StyleContext): EditResult => applyStyle(src, e(2, 3, 'div'), o, c, 'MyCard');
const T = (body: string, rest = '') => `<template>\n  ${body}\n</template>\n${rest}`;
const ok = (text: string) => ({ ok: true, text });

describe('layout utilities', () => {
  it('vuetify display flex -> d-flex', () => expect(run(T('<div>x</div>'), op('display', 'flex'), ctx('vuetify'))).toEqual(ok(T('<div class="d-flex">x</div>'))));
  it('vuetify replaces d-block with d-flex', () =>
    expect(run(T('<div class="a d-block">x</div>'), op('display', 'flex'), ctx('vuetify'))).toEqual(ok(T('<div class="a d-flex">x</div>'))));
  it('vuetify none -> d-none and null removes', () => {
    expect(run(T('<div>x</div>'), op('display', 'none'), ctx('vuetify'))).toEqual(ok(T('<div class="d-none">x</div>')));
    expect(run(T('<div class="d-flex">x</div>'), op('display', null), ctx('vuetify'))).toEqual(ok(T('<div>x</div>')));
  });
  it('tailwind flex-direction column -> flex-col, replacing flex-row', () => {
    expect(run(T('<div class="flex">x</div>'), op('flex-direction', 'column'), ctx('tailwind'))).toEqual(ok(T('<div class="flex flex-col">x</div>')));
    expect(run(T('<div class="flex flex-row">x</div>'), op('flex-direction', 'column'), ctx('tailwind'))).toEqual(ok(T('<div class="flex flex-col">x</div>')));
  });
  it('tailwind display none -> hidden, with a state', () => {
    expect(run(T('<div class="block">x</div>'), op('display', 'none'), ctx('tailwind'))).toEqual(ok(T('<div class="hidden">x</div>')));
    expect(run(T('<div class="flex hover:block">x</div>'), op('display', 'grid', 'hover'), ctx('tailwind'))).toEqual(ok(T('<div class="flex hover:grid">x</div>')));
  });
  it('vuetify display grid falls back to a generated class and rule', () =>
    expect(run(T('<div>x</div>'), op('display', 'grid'), ctx('vuetify'))).toEqual(
      ok(T('<div class="my-card-div">x</div>', '\n<style scoped>\n.my-card-div {\n  display: grid;\n}\n</style>\n')),
    ));
  it('scoped grid-column goes to a rule', () =>
    expect(run(T('<div>x</div>'), op('grid-column', 'span 2'), ctx('scoped'))).toEqual(
      ok(T('<div class="my-card-div">x</div>', '\n<style scoped>\n.my-card-div {\n  grid-column: span 2;\n}\n</style>\n')),
    ));
  it('tailwind grid-column is never a utility', () =>
    expect(run(T('<div>x</div>'), op('grid-column', 'span 2'), ctx('tailwind'))).toMatchObject({ ok: true, text: expect.stringContaining('grid-column: span 2;') }));
});
