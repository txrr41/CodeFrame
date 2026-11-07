import { describe, expect, it } from 'vitest';
import type { SourceEntry } from '@codeframe/core';
import { findIdCollisions } from '../src/collisions.js';

const e = (id: string, file: string, line: number, column = 3): SourceEntry => ({ id, file, line, column, tag: 'div', kind: 'element', inFor: false, inIf: false, inSlot: false });

describe('findIdCollisions', () => {
  it('reports an id used by two different places, across files and inside one file', () => {
    const others = new Map([['/p/src/A.vue', [e('aaaaaaa', 'src/A.vue', 2)]]]);
    expect(findIdCollisions(others, '/p/src/B.vue', [e('aaaaaaa', 'src/B.vue', 7), e('bbbbbbb', 'src/B.vue', 8), e('bbbbbbb', 'src/B.vue', 9)])).toEqual([
      { id: 'aaaaaaa', a: 'src/A.vue:2:3', b: 'src/B.vue:7:3' },
      { id: 'bbbbbbb', a: 'src/B.vue:8:3', b: 'src/B.vue:9:3' },
    ]);
  });
  it('ignores the file being replaced and identical places', () => {
    const others = new Map([['/p/src/B.vue', [e('aaaaaaa', 'src/B.vue', 7)]]]);
    expect(findIdCollisions(others, '/p/src/B.vue', [e('aaaaaaa', 'src/B.vue', 7)])).toEqual([]);
  });
});
