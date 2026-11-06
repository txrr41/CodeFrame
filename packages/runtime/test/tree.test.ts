import { beforeEach, expect, it } from 'vitest';
import { buildTree } from '../src/tree.js';

beforeEach(() => {
  document.body.innerHTML = '';
});

it('keeps only elements with ids and flattens the rest into the ancestor', () => {
  document.body.innerHTML =
    '<main data-cf="mainaaa"><div><p data-cf="paraaaa"></p></div><span data-cf="spanaaa"></span></main><footer></footer>';
  expect(buildTree(document.body)).toEqual([
    {
      key: 'mainaaa#0',
      ownId: 'mainaaa',
      useIds: [],
      children: [
        { key: 'paraaaa#0', ownId: 'paraaaa', useIds: [], children: [] },
        { key: 'spanaaa#0', ownId: 'spanaaa', useIds: [], children: [] },
      ],
    },
  ]);
});

it('numbers repeated ids in document order', () => {
  document.body.innerHTML = '<i data-cf="aaaaaaa"></i><b><i data-cf="aaaaaaa"></i></b>';
  expect(buildTree(document.body).map((n) => n.key)).toEqual(['aaaaaaa#0', 'aaaaaaa#1']);
});
