// Final review fix wave: real SFC text (the Passe-shaped fixture and Passe-like snippets) through the engine.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EditOp, SourceEntry, StyleProp } from '@codeframe/core';
import { applyEdit, describeNode, type StyleContext } from '../src/index.js';

// A CRLF checkout must not change the expectations below.
const fixture = (name: string) => readFileSync(new URL(`../../../fixtures/vue-vite/src/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** Entry of the element whose opening tag starts at `needle` (first occurrence). */
function at(source: string, needle: string, tag: string, file = 'src/components/X.vue'): SourceEntry {
  const offset = source.indexOf(needle);
  if (offset < 0) throw new Error(`no ${needle}`);
  const before = source.slice(0, offset);
  const line = before.split('\n').length;
  const column = offset - (before.lastIndexOf('\n') + 1) + 1;
  return { id: 'x', file, line, column, tag, kind: /^[A-Z]|-/.test(tag) ? 'component' : 'element', inFor: false, inIf: false, inSlot: false };
}

const scoped: StyleContext = { strategy: 'scoped', bem: false };
const vuetify = (bem = true): StyleContext => ({ strategy: 'vuetify', bem });
const T = (body: string, rest = '') => `<template>\n  ${body}\n</template>\n${rest}`;
const setText = (text: string): EditOp => ({ kind: 'setText', id: 'x', text });
const style = (property: StyleProp, value: string | null): EditOp => ({ kind: 'setStyle', id: 'x', property, value, state: null });

describe('C1: setText never overwrites slots, elements or comments', () => {
  it('the fixture BaseButton (<button class="base-button"><slot /></button>) is "elements" and setText is refused', () => {
    const src = fixture('components/BaseButton.vue');
    const button = at(src, '<button', 'button');
    expect(describeNode(src, button)!.text).toEqual({ source: 'elements', value: null, expression: null });
    expect(applyEdit(src, button, setText('Salvar'), scoped, 'BaseButton')).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('<slot>Padrão</slot> inside the element is not replaced', () => {
    const src = T('<button><slot>Padrão</slot></button>');
    const button = at(src, '<button', 'button');
    expect(describeNode(src, button)!.text.source).toBe('elements');
    expect(applyEdit(src, button, setText('Salvar'), scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('element children (<p><span>{{ a }}</span></p>) are not replaced', () => {
    const src = T('<p><span>{{ a }}</span></p>');
    const p = at(src, '<p', 'p');
    expect(describeNode(src, p)!.text.source).toBe('elements');
    expect(applyEdit(src, p, setText('Salvar'), scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('comment children are not dropped', () => {
    const only = T('<p><!-- note --></p>');
    expect(describeNode(only, at(only, '<p', 'p'))!.text.source).toBe('elements');
    expect(applyEdit(only, at(only, '<p', 'p'), setText('A'), scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
    const withText = T('<p>Oi <!-- note --></p>');
    expect(describeNode(withText, at(withText, '<p', 'p'))!.text.source).toBe('mixed');
    expect(applyEdit(withText, at(withText, '<p', 'p'), setText('A'), scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('"none" only when there are truly no children; setText then inserts', () => {
    const src = T('<p></p>');
    expect(describeNode(src, at(src, '<p', 'p'))!.text.source).toBe('none');
    expect(applyEdit(src, at(src, '<p', 'p'), setText('A'), scoped, 'X')).toEqual({ ok: true, text: T('<p>A</p>') });
  });

  it('the use site of the slot (<BaseButton>Click</BaseButton> in the fixture App.vue) takes the text', () => {
    const src = fixture('App.vue');
    const use = at(src, '<BaseButton', 'BaseButton', 'src/App.vue');
    expect(describeNode(src, use)!.text).toEqual({ source: 'static', value: 'Click', expression: null });
    const r = applyEdit(src, use, setText('Salvar'), scoped, 'App');
    expect(r).toEqual({ ok: true, text: src.replace('<BaseButton>Click</BaseButton>', '<BaseButton>Salvar</BaseButton>') });
  });
});

describe('I3: an existing rule of the element wins over a utility or a generated class', () => {
  it('Passe PageHeader: margin-top on .page-header__title { margin: 0 } goes into that rule, not mt-4', () => {
    const src = fixture('components/PageHeader.vue');
    const h1 = at(src, '<h1', 'h1');
    const r = applyEdit(src, h1, style('margin-top', '16px'), vuetify(), 'PageHeader');
    expect(r).toEqual({ ok: true, text: src.replace('.page-header__title {\n  margin: 0;\n}', '.page-header__title {\n  margin: 0;\n  margin-top: 16px;\n}') });
  });

  it('an existing longhand in the rule is replaced in place and a matching utility is dropped', () => {
    const src = T('<h1 class="title mt-2">Oi</h1>', '<style scoped>\n.title {\n  margin-top: 0;\n}\n</style>\n');
    expect(applyEdit(src, at(src, '<h1', 'h1'), style('margin-top', '16px'), vuetify(false), 'X')).toEqual({
      ok: true,
      text: T('<h1 class="title">Oi</h1>', '<style scoped>\n.title {\n  margin-top: 16px;\n}\n</style>\n'),
    });
  });

  it('shorthands: padding, gap, border-radius, border', () => {
    const cases: [string, StyleProp, string][] = [
      ['padding: 4px;', 'padding-left', '8px'],
      ['gap: 4px;', 'row-gap', '8px'],
      ['border-radius: 4px;', 'border-top-left-radius', '8px'],
      ['border: 1px solid red;', 'border-top-width', '2px'],
    ];
    for (const [decl, prop, value] of cases) {
      const src = T('<h1 class="t">Oi</h1>', `<style scoped>\n.t {\n  ${decl}\n}\n</style>\n`);
      expect(applyEdit(src, at(src, '<h1', 'h1'), style(prop, value), vuetify(false), 'X')).toEqual({
        ok: true,
        text: T('<h1 class="t">Oi</h1>', `<style scoped>\n.t {\n  ${decl}\n  ${prop}: ${value};\n}\n</style>\n`),
      });
    }
  });

  it('removing a value deletes the longhand from that rule and keeps the class', () => {
    const src = T('<h1 class="t">Oi</h1>', '<style scoped>\n.t {\n  margin: 0;\n  margin-top: 16px;\n}\n</style>\n');
    expect(applyEdit(src, at(src, '<h1', 'h1'), style('margin-top', null), vuetify(false), 'X')).toEqual({
      ok: true,
      text: T('<h1 class="t">Oi</h1>', '<style scoped>\n.t {\n  margin: 0;\n}\n</style>\n'),
    });
  });

  it('a class shared with another element is not edited (the generated class wins by order instead of a utility)', () => {
    const src = '<template>\n  <div>\n    <h1 class="t">A</h1>\n    <h2 class="t">B</h2>\n  </div>\n</template>\n<style scoped>\n.t {\n  margin: 0;\n}\n</style>\n';
    const r = applyEdit(src, at(src, '<h1', 'h1'), style('margin-top', '16px'), vuetify(false), 'MyCard');
    expect(r).toEqual({
      ok: true,
      text: '<template>\n  <div>\n    <h1 class="t my-card-h1">A</h1>\n    <h2 class="t">B</h2>\n  </div>\n</template>\n<style scoped>\n.t {\n  margin: 0;\n}\n\n.my-card-h1 {\n  margin-top: 16px;\n}\n</style>\n',
    });
  });

  it('minor 10 (BEM): a new property goes into the element\'s own BEM rule instead of page-header__h1', () => {
    const src = fixture('components/PageHeader.vue');
    const h1 = at(src, '<h1', 'h1');
    const r = applyEdit(src, h1, style('color', 'red'), { strategy: 'scoped', bem: true }, 'PageHeader');
    expect(r).toEqual({ ok: true, text: src.replace('.page-header__title {\n  margin: 0;\n}', '.page-header__title {\n  margin: 0;\n  color: red;\n}') });
    expect((r as { text: string }).text).not.toContain('page-header__h1');
  });
});

describe('I4: removeClass of a token the template does not own', () => {
  it('is notFound (Vuetify internals, :class, fall-through)', () => {
    const src = T('<v-btn class="mt-2" :class="x">Oi</v-btn>');
    const btn = at(src, '<v-btn', 'v-btn');
    for (const c of ['v-btn', 'v-theme--light', 'x']) {
      expect(applyEdit(src, btn, { kind: 'removeClass', id: 'x', className: c }, vuetify(false), 'X')).toEqual({ ok: false, reason: 'notFound', detail: null });
    }
    expect(applyEdit(src, btn, { kind: 'removeClass', id: 'x', className: 'mt-2' }, vuetify(false), 'X')).toEqual({ ok: true, text: T('<v-btn :class="x">Oi</v-btn>') });
  });
});

describe('I5: Tailwind class names', () => {
  const tw: StyleContext = { strategy: 'tailwind', bem: false };
  it.each(['md:p-4', 'hover:pt-4', 'w-[10px]'])('adds and removes %s', (c) => {
    const src = T('<h1>Oi</h1>');
    const h1 = at(src, '<h1', 'h1');
    const added = applyEdit(src, h1, { kind: 'addClass', id: 'x', className: c }, tw, 'X');
    expect(added).toEqual({ ok: true, text: T(`<h1 class="${c}">Oi</h1>`) });
    expect(applyEdit((added as { text: string }).text, h1, { kind: 'removeClass', id: 'x', className: c }, tw, 'X')).toEqual({ ok: true, text: src });
  });
  it("content-['x'] only in a double-quoted (or new) class attribute", () => {
    const c = "content-['x']";
    const src = T('<h1 class="a">Oi</h1>');
    expect(applyEdit(src, at(src, '<h1', 'h1'), { kind: 'addClass', id: 'x', className: c }, tw, 'X')).toEqual({ ok: true, text: T(`<h1 class="a ${c}">Oi</h1>`) });
    const single = T("<h1 class='a'>Oi</h1>");
    expect(applyEdit(single, at(single, '<h1', 'h1'), { kind: 'addClass', id: 'x', className: c }, tw, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
  });
  it.each(['a"b', 'a<b', 'a>b', 'a`b', 'a b', ''])('refuses %j', (c) => {
    const src = T('<h1>Oi</h1>');
    expect(applyEdit(src, at(src, '<h1', 'h1'), { kind: 'addClass', id: 'x', className: c }, tw, 'X')).toMatchObject({ ok: false, reason: 'unsupported' });
  });
});

describe('minor 7: setProp names', () => {
  const src = T('<BaseButton>Ok</BaseButton>');
  const use = at(src, '<BaseButton', 'BaseButton');
  it.each(['v-if', 'v-model', 'title:x', 'model.trim', 'onClick', 'on-click', 'onclick', 'onkeydown'])('refuses %s', (name) =>
    expect(applyEdit(src, use, { kind: 'setProp', id: 'x', name, value: 'a' }, scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' }),
  );
  it.each(['title', 'only', 'one-line', 'online'])('accepts %s', (name) =>
    expect(applyEdit(src, use, { kind: 'setProp', id: 'x', name, value: 'a' }, scoped, 'X')).toEqual({ ok: true, text: T(`<BaseButton ${name}="a">Ok</BaseButton>`) }),
  );
});

describe('minor 8: style values with unbalanced quotes or parentheses', () => {
  const src = T('<h1>Oi</h1>');
  it.each(['"Inter', "'Inter", 'rgb(0, 0, 0', 'rgb(0, 0, 0))', ')('])('refuses %j', (v) =>
    expect(applyEdit(src, at(src, '<h1', 'h1'), style('font-family', v), scoped, 'X')).toMatchObject({ ok: false, reason: 'unsupported' }),
  );
  it('accepts balanced values', () =>
    expect(applyEdit(src, at(src, '<h1', 'h1'), style('font-family', '"Inter", sans-serif'), scoped, 'X')).toMatchObject({ ok: true }));
});
