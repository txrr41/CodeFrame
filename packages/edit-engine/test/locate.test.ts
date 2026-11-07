import { describe, expect, it } from 'vitest';
import type { SourceEntry } from '@codeframe/core';
import { describeNode, locate, type Located } from '../src/index.js';

const sfc = '<template>\n  <div class="a">\n    <h1>{{ title }}</h1>\n    <p>Oi <b>x</b></p>\n    <BaseButton :size="2" disabled>Ok</BaseButton>\n  </div>\n</template>\n';
const e = (line: number, column: number, tag: string) =>
  ({ id: 'x', file: 'src/A.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;

describe('locate', () => {
  it('locates by line and column', () => expect((locate(sfc, e(3, 5, 'h1')) as Located).node.tag).toBe('h1'));
  it('rejects a stale entry', () => expect(locate(sfc, e(3, 5, 'h2'))).toEqual({ fail: 'stale' }));
  it('rejects a position with no element', () => expect(locate(sfc, e(3, 6, 'h1'))).toEqual({ fail: 'stale' }));
  it('fails without a template', () => expect(locate('<script>1</script>', e(1, 1, 'a'))).toEqual({ fail: 'notFound' }));
  it('describes interpolation text', () => expect(describeNode(sfc, e(3, 5, 'h1'))!.text).toEqual({ source: 'interpolation', value: null, expression: 'title' }));
  it('describes mixed text', () => expect(describeNode(sfc, e(4, 5, 'p'))!.text.source).toBe('mixed'));
  it('describes attrs', () =>
    expect(describeNode(sfc, e(5, 5, 'BaseButton'))!.attrs).toEqual([{ name: 'size', value: '2', bound: true }, { name: 'disabled', value: null, bound: false }]));
  it('keeps CRLF info', () => expect((locate(sfc.replace(/\n/g, '\r\n'), e(3, 5, 'h1')) as Located).eol).toBe('\r\n'));
  it('describes classes', () => {
    const n = describeNode(sfc, e(2, 3, 'div'))!;
    expect(n.staticClasses).toEqual(['a']);
    expect(n.attrs).toEqual([]);
  });
});
