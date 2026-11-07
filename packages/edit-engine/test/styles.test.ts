import { describe, expect, it } from 'vitest';
import type { EditOp, PseudoState, SourceEntry, StyleProp } from '@codeframe/core';
import { applyStyle, type EditResult, type StyleContext } from '../src/index.js';

const e = (line: number, column: number, tag: string) =>
  ({ id: 'x', file: 'src/MyCard.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
type StyleOp = Extract<EditOp, { kind: 'setStyle' }>;
const op = (property: StyleProp, value: string | null, state: PseudoState | null = null): StyleOp => ({ kind: 'setStyle', id: 'x', property, value, state });
const ctx = (strategy: StyleContext['strategy'], bem = false): StyleContext => ({ strategy, bem });
const run = (src: string, entry: SourceEntry, o: StyleOp, c: StyleContext): EditResult => applyStyle(src, entry, o, c, 'MyCard');
const T = (body: string, rest = '') => `<template>\n  ${body}\n</template>\n${rest}`;
const h1 = e(2, 3, 'h1');
const ok = (text: string) => ({ ok: true, text });

describe('utilities', () => {
  it('vuetify padding-top 16px -> pt-4', () => expect(run(T('<h1>Oi</h1>'), h1, op('padding-top', '16px'), ctx('vuetify'))).toEqual(ok(T('<h1 class="pt-4">Oi</h1>'))));
  it('vuetify replaces pt-2 with pt-4', () =>
    expect(run(T('<h1 class="a pt-2 b">Oi</h1>'), h1, op('padding-top', '16px'), ctx('vuetify'))).toEqual(ok(T('<h1 class="a pt-4 b">Oi</h1>'))));
  it('vuetify negative margin', () => expect(run(T('<h1>Oi</h1>'), h1, op('margin-left', '-8px'), ctx('vuetify'))).toEqual(ok(T('<h1 class="ml-n2">Oi</h1>'))));
  it('vuetify null removes the utility', () =>
    expect(run(T('<h1 class="a pt-2">Oi</h1>'), h1, op('padding-top', null), ctx('vuetify'))).toEqual(ok(T('<h1 class="a">Oi</h1>'))));
  it('tailwind hover -> hover:pt-4', () =>
    expect(run(T('<h1 class="pt-2 hover:pt-2">Oi</h1>'), h1, op('padding-top', '16px', 'hover'), ctx('tailwind'))).toEqual(
      ok(T('<h1 class="pt-2 hover:pt-4">Oi</h1>')),
    ));
  it('tailwind negative margin and large scale', () => {
    expect(run(T('<h1>Oi</h1>'), h1, op('margin-top', '-8px'), ctx('tailwind'))).toEqual(ok(T('<h1 class="-mt-2">Oi</h1>')));
    expect(run(T('<h1>Oi</h1>'), h1, op('padding-top', '96px'), ctx('tailwind'))).toEqual(ok(T('<h1 class="pt-24">Oi</h1>')));
  });
});

describe('scoped', () => {
  it('13px falls back to a generated class and a scoped rule', () =>
    expect(run(T('<h1 class="pt-2">Oi</h1>', '\n<style scoped>\n.a {\n  color: red;\n}\n</style>\n'), h1, op('padding-top', '13px'), ctx('vuetify'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '\n<style scoped>\n.a {\n  color: red;\n}\n\n.my-card-h1 {\n  padding-top: 13px;\n}\n</style>\n')),
    ));
  it('scoped state -> .x:hover', () =>
    expect(run(T('<h1 class="my-card-h1">Oi</h1>', '\n<style scoped>\n.my-card-h1 {\n  color: red;\n}\n</style>\n'), h1, op('color', 'blue', 'hover'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '\n<style scoped>\n.my-card-h1 {\n  color: red;\n}\n\n.my-card-h1:hover {\n  color: blue;\n}\n</style>\n')),
    ));
  it('vuetify with state goes to scoped', () =>
    expect(run(T('<h1>Oi</h1>', '\n<style scoped>\n</style>\n'), h1, op('padding-top', '16px', 'hover'), ctx('vuetify'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '\n<style scoped>\n.my-card-h1:hover {\n  padding-top: 16px;\n}\n</style>\n')),
    ));
  it('replaces a declaration in place and keeps the rule indentation', () =>
    expect(run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n\tcolor: red;\n}\n</style>\n'), h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n\tcolor: blue;\n}\n</style>\n')),
    ));
  it('appends with the indentation of the rule', () =>
    expect(run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n\tcolor: red;\n}\n</style>\n'), h1, op('opacity', '0.5'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n\tcolor: red;\n\topacity: 0.5;\n}\n</style>\n')),
    ));
  it('removes a declaration', () =>
    expect(
      run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: red;\n  opacity: 0.5;\n}\n</style>\n'), h1, op('color', null), ctx('scoped')),
    ).toEqual(ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  opacity: 0.5;\n}\n</style>\n'))));
  it('removes an empty rule', () =>
    expect(
      run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.a {\n  color: red;\n}\n\n.my-card-h1 {\n  color: red;\n}\n</style>\n'), h1, op('color', null), ctx('scoped')),
    ).toEqual(ok(T('<h1>Oi</h1>', '<style scoped>\n.a {\n  color: red;\n}\n</style>\n'))));
  it('null without rule is a no-op', () => expect(run(T('<h1>Oi</h1>'), h1, op('color', null), ctx('scoped'))).toEqual(ok(T('<h1>Oi</h1>'))));
  it('bem name from the root class', () => {
    const src = '<template>\n  <div class="card">\n    <h1>Oi</h1>\n  </div>\n</template>\n<style scoped>\n</style>\n';
    expect(run(src, e(3, 5, 'h1'), op('color', 'red'), ctx('scoped', true))).toEqual(
      ok('<template>\n  <div class="card">\n    <h1 class="card__h1">Oi</h1>\n  </div>\n</template>\n<style scoped>\n.card__h1 {\n  color: red;\n}\n</style>\n'),
    );
  });
  it('suffixes a name used by another element', () => {
    const src = '<template>\n  <div>\n    <h1 class="my-card-h1">A</h1>\n    <h1>B</h1>\n  </div>\n</template>\n<style scoped>\n</style>\n';
    expect(run(src, e(4, 5, 'h1'), op('color', 'red'), ctx('scoped'))).toEqual(
      ok('<template>\n  <div>\n    <h1 class="my-card-h1">A</h1>\n    <h1 class="my-card-h1-2">B</h1>\n  </div>\n</template>\n<style scoped>\n.my-card-h1-2 {\n  color: red;\n}\n</style>\n'),
    );
  });
  it('refuses values that would break the css', () =>
    expect(run(T('<h1>Oi</h1>'), h1, op('color', 'red; } .x {'), ctx('scoped'))).toMatchObject({ ok: false, reason: 'unsupported' }));
});

describe('picks the scoped block', () => {
  it('skips a plain <style> and writes into <style scoped lang="scss">', () =>
    expect(
      run(T('<h1>Oi</h1>', '<style>\n.g { color: red; }\n</style>\n<style scoped lang="scss">\n.a {\n  color: red;\n}\n</style>\n'), h1, op('color', 'blue'), ctx('scoped')),
    ).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style>\n.g { color: red; }\n</style>\n<style scoped lang="scss">\n.a {\n  color: red;\n}\n\n.my-card-h1 {\n  color: blue;\n}\n</style>\n')),
    ));
  it('creates a new scoped block and leaves <style module> intact', () =>
    expect(run(T('<h1>Oi</h1>', '<style module>\n.g { color: red; }\n</style>\n'), h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style module>\n.g { color: red; }\n</style>\n\n<style scoped>\n.my-card-h1 {\n  color: blue;\n}\n</style>\n')),
    ));
});

describe('new style block uses the file eol', () => {
  it('crlf', () =>
    expect(run('<template>\r\n  <h1>Oi</h1>\r\n</template>\r\n', h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok('<template>\r\n  <h1 class="my-card-h1">Oi</h1>\r\n</template>\r\n\r\n<style scoped>\r\n.my-card-h1 {\r\n  color: blue;\r\n}\r\n</style>\r\n'),
    ));
});

describe('inline', () => {
  it('only with the inline strategy', () => {
    expect(run(T('<h1 style="color: red; opacity: 1">Oi</h1>'), h1, op('color', 'blue'), ctx('inline'))).toEqual(ok(T('<h1 style="color: blue; opacity: 1">Oi</h1>')));
    expect(run(T('<h1>Oi</h1>'), h1, op('color', 'blue'), ctx('inline'))).toEqual(ok(T('<h1 style="color: blue">Oi</h1>')));
    expect(run(T('<h1 style="color: red">Oi</h1>'), h1, op('color', null), ctx('inline'))).toEqual(ok(T('<h1>Oi</h1>')));
  });
  it('refuses state', () => expect(run(T('<h1>Oi</h1>'), h1, op('color', 'blue', 'hover'), ctx('inline'))).toMatchObject({ ok: false, reason: 'unsupported' }));
});

describe('edge cases', () => {
  it('appends to an existing rule in a crlf file', () =>
    expect(run('<template>\r\n  <h1 class="my-card-h1">Oi</h1>\r\n</template>\r\n<style scoped>\r\n.my-card-h1 {\r\n  color: red;\r\n}\r\n</style>\r\n', h1, op('opacity', '0'), ctx('scoped'))).toEqual(
      ok('<template>\r\n  <h1 class="my-card-h1">Oi</h1>\r\n</template>\r\n<style scoped>\r\n.my-card-h1 {\r\n  color: red;\r\n  opacity: 0;\r\n}\r\n</style>\r\n'),
    ));
  it('single-line rule and missing semicolon', () =>
    expect(run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 { color: red }\n</style>\n'), h1, op('opacity', '0'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 { color: red; opacity: 0; }\n</style>\n')),
    ));
  it('ignores scss comments and nested rules', () =>
    expect(
      run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped lang="scss">\n// .my-card-h1 { }\n.my-card-h1 {\n  color: red; // x\n  &:hover { color: blue; }\n}\n</style>\n'), h1, op('color', 'green'), ctx('scoped')),
    ).toEqual(ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped lang="scss">\n// .my-card-h1 { }\n.my-card-h1 {\n  color: green; // x\n  &:hover { color: blue; }\n}\n</style>\n'))));
  it('a utility value removes the scoped declaration of the same property', () =>
    expect(
      run(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  padding-top: 13px;\n  color: red;\n}\n</style>\n'), h1, op('padding-top', '8px'), ctx('vuetify')),
    ).toEqual(ok(T('<h1 class="my-card-h1 pt-2">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: red;\n}\n</style>\n'))));
  it('never touches a non-scoped <style> rule with the same selector', () => {
    const src = T('<h1 class="my-card-h1">Oi</h1>', '<style>\n.my-card-h1 { color: red; }\n</style>\n');
    const r = run(src, h1, op('color', 'blue'), ctx('scoped'));
    expect(r).toEqual(ok(src + '\n<style scoped>\n.my-card-h1 {\n  color: blue;\n}\n</style>\n'));
  });
});

describe('review fixes', () => {
  it('bem: editing the root itself uses the file-based name', () => {
    const src = '<template>\n  <div class="card">\n    <h1>Oi</h1>\n  </div>\n</template>\n<style scoped>\n</style>\n';
    expect(run(src, e(2, 3, 'div'), op('color', 'red'), ctx('scoped', true))).toEqual(
      ok('<template>\n  <div class="card my-card-div">\n    <h1>Oi</h1>\n  </div>\n</template>\n<style scoped>\n.my-card-div {\n  color: red;\n}\n</style>\n'),
    );
  });
  it('bem: root block skips utility classes and elements', () => {
    const src = '<template>\n  <div class="d-flex pa-4 card__x card">\n    <h1>Oi</h1>\n  </div>\n</template>\n<style scoped>\n</style>\n';
    expect(run(src, e(3, 5, 'h1'), op('color', 'red'), ctx('scoped', true))).toMatchObject({ ok: true, text: expect.stringContaining('<h1 class="card__h1">') });
  });
  it('bem: root with only utility classes falls back to the file name', () => {
    const src = '<template>\n  <div class="d-flex text-center">\n    <h1>Oi</h1>\n  </div>\n</template>\n<style scoped>\n</style>\n';
    expect(run(src, e(3, 5, 'h1'), op('color', 'red'), ctx('scoped', true))).toMatchObject({ ok: true, text: expect.stringContaining('<h1 class="my-card-h1">') });
  });
  const scss = (body: string) => T('<h1 class="my-card-h1">Oi</h1>', `<style scoped lang="scss">\n${body}\n</style>\n`);
  it('// inside url(...) is not a comment', () => {
    const before = scss('.my-card-h1 {\n  background: url(http://x/y.png);\n  color: red;\n}');
    expect(run(before, h1, op('color', 'blue'), ctx('scoped'))).toEqual(ok(scss('.my-card-h1 {\n  background: url(http://x/y.png);\n  color: blue;\n}')));
    expect(run(before, h1, op('color', null), ctx('scoped'))).toEqual(ok(scss('.my-card-h1 {\n  background: url(http://x/y.png);\n}')));
  });
  it('// inside url(...) on a single line does not hide later rules', () => {
    const before = scss('.a { background: url(//x/y.png); }\n.my-card-h1 {\n  color: red;\n}');
    expect(run(before, h1, op('color', 'blue'), ctx('scoped'))).toEqual(ok(scss('.a { background: url(//x/y.png); }\n.my-card-h1 {\n  color: blue;\n}')));
  });
  it('never writes braces into a sass or stylus block', () => {
    for (const lang of ['sass', 'stylus']) {
      const src = T('<h1>Oi</h1>', `<style scoped lang="${lang}">\n.a\n  color: red\n</style>\n`);
      expect(run(src, h1, op('color', 'blue'), ctx('scoped'))).toEqual(
        ok(T('<h1 class="my-card-h1">Oi</h1>', `<style scoped lang="${lang}">\n.a\n  color: red\n</style>\n\n<style scoped>\n.my-card-h1 {\n  color: blue;\n}\n</style>\n`)),
      );
    }
  });
  it('uses a later usable scoped block after a sass one', () => {
    const src = T('<h1>Oi</h1>', '<style scoped lang="sass">\n.a\n  color: red\n</style>\n<style scoped>\n</style>\n');
    expect(run(src, h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped lang="sass">\n.a\n  color: red\n</style>\n<style scoped>\n.my-card-h1 {\n  color: blue;\n}\n</style>\n')),
    );
  });
  it('skips <style scoped src>', () => {
    const src = T('<h1>Oi</h1>', '<style scoped src="./a.css"></style>\n');
    expect(run(src, h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped src="./a.css"></style>\n\n<style scoped>\n.my-card-h1 {\n  color: blue;\n}\n</style>\n')),
    );
  });
  it('keeps a trailing comment when replacing a value', () => {
    const src = T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: red /* brand */;\n}\n</style>\n');
    expect(run(src, h1, op('color', 'blue'), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: blue /* brand */;\n}\n</style>\n')),
    );
  });
  it('removing the last rule of a generated class removes the class', () => {
    const src = T('<h1 class="a my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: red;\n}\n</style>\n');
    expect(run(src, h1, op('color', null), ctx('scoped'))).toEqual(ok(T('<h1 class="a">Oi</h1>', '<style scoped>\n</style>\n')));
  });
  it('keeps the class while another rule (a state) still uses it', () => {
    const src = T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  color: red;\n}\n\n.my-card-h1:hover {\n  color: blue;\n}\n</style>\n');
    expect(run(src, h1, op('color', null), ctx('scoped'))).toEqual(
      ok(T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1:hover {\n  color: blue;\n}\n</style>\n')),
    );
  });
  it('a utility that empties the scoped rule removes the generated class too', () => {
    const src = T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1 {\n  padding-top: 13px;\n}\n</style>\n');
    expect(run(src, h1, op('padding-top', '8px'), ctx('vuetify'))).toEqual(ok(T('<h1 class="pt-2">Oi</h1>', '<style scoped>\n</style>\n')));
  });
});

describe('review fixes: class usage', () => {
  it('a rule of another generated class with a longer name does not keep the class', () => {
    const src = T('<h1 class="my-card-h1">Oi</h1>', '<style scoped>\n.my-card-h1-2 {\n  color: red;\n}\n\n.my-card-h1 {\n  color: red;\n}\n</style>\n');
    expect(run(src, h1, op('color', null), ctx('scoped'))).toEqual(ok(T('<h1>Oi</h1>', '<style scoped>\n.my-card-h1-2 {\n  color: red;\n}\n</style>\n')));
  });
});
