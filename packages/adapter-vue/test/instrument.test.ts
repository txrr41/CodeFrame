import { describe, it, expect } from 'vitest';
import { parse, compileTemplate } from '@vue/compiler-sfc';
import { instrumentSfc } from '../src/index.js';

const sfc = `<template>\n  <div class="a">\n    <BaseButton v-for="i in 3" :key="i">Oi</BaseButton>\n    <template v-if="x"><span>t</span></template>\n    <slot />\n  </div>\n</template>\n<script setup>const x = true</script>`;
const out = instrumentSfc(sfc, '/p/src/App.vue', '/p')!;

describe('instrumentSfc', () => {
  it('marks elements and components', () => {
    expect(out.entries.map((e) => e.tag)).toEqual(['div', 'BaseButton', 'span']);
    expect(out.entries[1]).toMatchObject({ kind: 'component', line: 3, column: 5, inFor: true, file: 'src/App.vue' });
    expect(out.entries[2]).toMatchObject({ inIf: true, inSlot: false });
    expect(out.code).toContain(`<div data-cf="${out.entries[0].id}" class="a">`);
  });
  it('marks component use sites with a valueless data-cf-u-<id> attribute', () => {
    expect(out.code).toContain(`<BaseButton data-cf-u-${out.entries[1].id} v-for=`);
    expect(out.code).not.toContain(`<BaseButton data-cf=`);
  });
  it('skips template and slot tags', () => expect(out.code).toMatch(/<template v-if="x">/));
  it('is idempotent', () => expect(instrumentSfc(out.code, '/p/src/App.vue', '/p')!.code).toBe(out.code));
  it('returns null for pug and script-only files', () => {
    expect(instrumentSfc('<template lang="pug">div</template>', '/p/a.vue', '/p')).toBeNull();
    expect(instrumentSfc('<script setup>1</script>', '/p/a.vue', '/p')).toBeNull();
  });
  it('instrumented output still compiles', () => {
    for (const tpl of ['<template v-for="i in 2" :key="i"><b/></template>', '<component :is="c"/>', '<Teleport to="body"><p/></Teleport>', 'só texto']) {
      const r = instrumentSfc(`<template>${tpl}</template>`, '/p/x.vue', '/p');
      const code = r ? r.code : `<template>${tpl}</template>`;
      const { descriptor } = parse(code);
      expect(compileTemplate({ source: descriptor.template!.content, filename: 'x.vue', id: 'x' }).errors).toEqual([]);
    }
  });
  it('uses absolute offsets (script block before template)', () => {
    const s = `<script setup>const x = 1</script>\n<template>\n  <p>a</p>\n</template>`;
    const r = instrumentSfc(s, '/p/b.vue', '/p')!;
    expect(r.entries[0]).toMatchObject({ tag: 'p', line: 3, column: 3 });
    expect(r.code).toContain(`<p data-cf="${r.entries[0].id}">a</p>`);
  });
  it('instruments <component :is> like a component', () => {
    const r = instrumentSfc('<template><component :is="c"/></template>', '/p/x.vue', '/p')!;
    expect(r.entries[0]).toMatchObject({ tag: 'component', kind: 'component' });
  });
});
