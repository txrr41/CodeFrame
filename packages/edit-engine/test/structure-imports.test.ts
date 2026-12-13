import { describe, expect, it } from 'vitest';
import type { SourceEntry } from '@codeframe/core';
import { applyEdit, type EditResult } from '../src/index.js';

const e = (line: number, column: number, tag: string, file = 'src/App.vue') =>
  ({ id: 'x', file, line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
const ctx = { strategy: 'scoped', bem: false } as const;
const BODY = '<template>\n  <main>\n    <p>x</p>\n  </main>\n</template>\n';
const node = { type: 'component', name: 'BaseButton', file: 'src/components/BaseButton.vue' } as const;
const lineOfP = (src: string) => src.slice(0, src.indexOf('<p>')).split('\n').length;
const add = (script: string, file = 'src/App.vue'): EditResult => {
  const src = `<script setup>\n${script}</script>\n${BODY}`;
  return applyEdit(src, e(lineOfP(src), 5, 'p', file), { kind: 'insert', id: 'x', position: 'after', node }, ctx, 'App');
};
const imports = (r: EditResult) => (r.ok ? r.text.slice(r.text.indexOf('<script setup>'), r.text.indexOf('</script>')) : '');

describe('addImport style', () => {
  it('copies the quote and the semicolon of the last import', () => {
    expect(imports(add('import A from "./A.vue";\nconst a = 1\n'))).toBe('<script setup>\nimport A from "./A.vue";\nimport BaseButton from "./components/BaseButton.vue";\nconst a = 1\n');
    expect(imports(add("import A from './A.vue'\n"))).toBe("<script setup>\nimport A from './A.vue'\nimport BaseButton from './components/BaseButton.vue'\n");
  });
  it('keeps single quotes and no semicolon without imports', () => {
    expect(imports(add('const a = 1\n'))).toBe("<script setup>\nimport BaseButton from './components/BaseButton.vue'\nconst a = 1\n");
  });
});

describe('addImport existing bindings', () => {
  const same = [
    "import BaseButton, { y } from './components/BaseButton.vue'\n",
    "import BaseButton from './components/BaseButton.vue' // the button\n",
    "import BaseButton from '@/components/BaseButton.vue'\n",
    "import BaseButton from './components/BaseButton'\n",
  ];
  for (const s of same)
    it(`adds nothing for ${s.trim()}`, () => {
      const r = add(s);
      expect(r).toMatchObject({ ok: true });
      if (r.ok) expect(r.text.match(/BaseButton/g)!.length).toBe(s.match(/BaseButton/g)!.length + 1);
    });
  const other = [
    "import { BaseButton } from './other.ts'\n",
    "import { x as BaseButton } from './other.ts'\n",
    "import * as BaseButton from './other.ts'\n",
    "import type BaseButton from './components/BaseButton.vue'\n",
    "import { BaseButton } from 'ui-lib'\n",
    "import BaseButton from 'ui-lib'\n",
    "import BaseButton from '@/admin/BaseButton.vue'\n",
  ];
  for (const s of other)
    it(`refuses a name bound by ${s.trim()}`, () => {
      expect(add(s)).toEqual({ ok: false, reason: 'unsupported', detail: 'nameTaken' });
    });
  it('still refuses a plain default import from another path', () => {
    expect(add("import BaseButton from './other/BaseButton.vue'\n")).toEqual({ ok: false, reason: 'unsupported', detail: 'nameTaken' });
  });
  it('refuses another path even with a trailing comment', () => {
    expect(add("import BaseButton from './elsewhere.vue' // the button\n")).toEqual({ ok: false, reason: 'unsupported', detail: 'nameTaken' });
  });
  it('places the new import after a commented import line', () => {
    expect(imports(add("import A from './A.vue' // a\nconst a = 1\n"))).toBe(
      "<script setup>\nimport A from './A.vue' // a\nimport BaseButton from './components/BaseButton.vue'\nconst a = 1\n",
    );
  });
});

describe('relativeSpecifier', () => {
  it('normalises dot segments', () => {
    const r = add('', 'src/pages/A.vue');
    const via = applyEdit(
      '<script setup>\n</script>\n' + BODY,
      e(5, 5, 'p', 'src/pages/A.vue'),
      { kind: 'insert', id: 'x', position: 'after', node: { ...node, file: 'src/pages/../components/BaseButton.vue' } },
      ctx,
      'A',
    );
    expect(r.ok).toBe(true);
    expect(via.ok && via.text).toContain("import BaseButton from '../components/BaseButton.vue'");
    const dot = applyEdit(
      '<script setup>\n</script>\n' + BODY,
      e(5, 5, 'p', 'src/A.vue'),
      { kind: 'insert', id: 'x', position: 'after', node: { ...node, file: './src/./components/BaseButton.vue' } },
      ctx,
      'A',
    );
    expect(dot.ok && dot.text).toContain("import BaseButton from './components/BaseButton.vue'");
  });
});

describe('structure refusals', () => {
  it('treats an unclosed container as unparsable (the parser rejects it before the container guard)', () => {
    const r = applyEdit('<template>\n  <div>\n</template>\n', e(2, 3, 'div'), { kind: 'insert', id: 'x', position: 'inside', node: { type: 'element', tag: 'p', text: null } }, ctx, 'App');
    expect(r).toEqual({ ok: false, reason: 'notFound', detail: null });
  });
  it('refuses an insert next to a node that cannot be placed in its chain', () => {
    const src = '<template>\n  <p v-if="a">x</p>\n  <p v-else>y</p>\n</template>\n';
    expect(applyEdit(src, e(2, 3, 'p'), { kind: 'insert', id: 'x', position: 'after', node: { type: 'element', tag: 'b', text: null } }, ctx, 'App')).toEqual({
      ok: false,
      reason: 'unsupported',
      detail: 'ifChain',
    });
  });
});

describe('unused import', () => {
  const del = (src: string, line: number) => applyEdit(src, e(line, 5, 'BaseButton'), { kind: 'delete', id: 'x' }, ctx, 'App');
  const head = "<script setup>\nimport BaseButton from './components/BaseButton.vue'\n";
  it('is offered when nothing else refers to the component', () => {
    const r = del(`${head}</script>\n<template>\n  <main>\n    <BaseButton />\n  </main>\n</template>\n`, 6);
    expect(r).toMatchObject({ ok: true, unusedImport: 'BaseButton' });
  });
  it('is not offered while :is or the script still use it', () => {
    const viaIs = del(`${head}</script>\n<template>\n  <main>\n    <BaseButton />\n    <component :is="BaseButton" />\n  </main>\n</template>\n`, 6);
    expect(viaIs.ok && viaIs.unusedImport).toBeFalsy();
    const viaScript = del(`${head}const list = [BaseButton]\n</script>\n<template>\n  <main>\n    <BaseButton />\n  </main>\n</template>\n`, 7);
    expect(viaScript.ok && viaScript.unusedImport).toBeFalsy();
  });
  it('removeImport refuses while an expression uses it', () => {
    const src = `${head}</script>\n<template>\n  <component :is="BaseButton" />\n</template>\n`;
    expect(applyEdit(src, e(5, 3, 'component'), { kind: 'removeImport', id: 'x', name: 'BaseButton' }, ctx, 'App')).toEqual({ ok: false, reason: 'unsupported', detail: 'inUse' });
  });
});
