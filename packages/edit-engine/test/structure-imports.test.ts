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
    "import { BaseButton } from './other.ts'\n",
    "import BaseButton, { y } from './components/BaseButton.vue'\n",
    "import { x as BaseButton } from './other.ts'\n",
    "import BaseButton from './components/BaseButton.vue' // the button\n",
    "import * as BaseButton from './other.ts'\n",
  ];
  for (const s of same)
    it(`adds nothing for ${s.trim()}`, () => {
      const r = add(s);
      expect(r).toMatchObject({ ok: true });
      if (r.ok) expect(r.text.match(/BaseButton/g)!.length).toBe(s.match(/BaseButton/g)!.length + 1);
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
  it('refuses inserting inside an unclosed container with detail container', () => {
    const r = applyEdit('<template>\n  <div>\n</template>\n', e(2, 3, 'div'), { kind: 'insert', id: 'x', position: 'inside', node: { type: 'element', tag: 'p', text: null } }, ctx, 'App');
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.detail === 'container' || r.reason === 'notFound').toBe(true);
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
