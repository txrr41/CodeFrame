import { describe, expect, it } from 'vitest';
import type { SourceEntry } from '@codeframe/core';
import { SourceIndex, readSnippet } from '../src/source-index.js';

const entry: SourceEntry = { id: 'abc1234', file: 'src/App.vue', line: 3, column: 5, tag: 'div', kind: 'element', inFor: false, inIf: false, inSlot: false };
const index = new SourceIndex(async () => [entry]);

describe('SourceIndex', () => {
  it('refresh then get', async () => {
    expect(index.get('abc1234')).toBeUndefined();
    await index.refresh();
    expect(index.get('abc1234')).toEqual(entry);
  });
  it('resolves file uri on windows root', () => {
    expect(index.fileUri('C:\\proj', entry)).toBe('file:///c%3A/proj/src/App.vue');
  });
  it('resolves file uri on posix root', () => {
    expect(index.fileUri('/home/u/my proj', entry)).toBe('file:///home/u/my%20proj/src/App.vue');
  });
});

describe('readSnippet', () => {
  it('snippet highlights the line', () => {
    expect(readSnippet('a\nb\nc\nd\ne\nf\ng', 4, 2)).toEqual({ startLine: 2, lines: ['b', 'c', 'd', 'e', 'f'], highlight: 4 });
  });
  it('clamps at edges', () => {
    expect(readSnippet('a\nb\nc', 1, 3)).toEqual({ startLine: 1, lines: ['a', 'b', 'c'], highlight: 1 });
  });
});
