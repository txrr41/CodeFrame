import { describe, expect, it } from 'vitest';
import type { NodeRef, SourceEntry, TreeNode } from '@codeframe/core';
import { containerId, fileUsages, insertPlacement, placementFor, sampleKeyFor, siblingMove, structuralId } from '../src/structure';

const entry = (id: string, tag: string, over: Partial<SourceEntry> = {}): SourceEntry => ({
  id,
  file: 'src/App.vue',
  line: 1,
  column: 1,
  tag,
  kind: 'element',
  inFor: false,
  inIf: false,
  inSlot: false,
  ...over,
});

const entries: Record<string, SourceEntry> = Object.fromEntries(
  [
    entry('pp', 'p'),
    entry('li', 'li', { inFor: true }),
    entry('bb', 'BaseButton', { kind: 'component' }),
    entry('bbroot', 'button', { file: 'src/components/BaseButton.vue' }),
    entry('bb2', 'BaseButton', { kind: 'component', file: 'src/pages/Other.vue' }),
    entry('img', 'img'),
    entry('other', 'div', { file: 'src/Other.vue' }),
    entry('a', 'div'),
    entry('b', 'div'),
  ].map((e) => [e.id, e]),
);

const ref = (key: string, ownId: string | undefined, useIds: string[] = []): NodeRef => (ownId === undefined ? { key, useIds } : { key, ownId, useIds });
const node = (r: NodeRef): TreeNode => ({ ...r, children: [] });

describe('structure', () => {
  it('structuralId prefers the use site, containerId needs an element', () => {
    expect(structuralId(ref('k', 'bbroot', ['bb']))).toBe('bb');
    expect(structuralId(ref('k', 'pp'))).toBe('pp');
    expect(containerId(ref('k', 'pp'), entries)).toBe('pp');
    expect(containerId(ref('k', undefined, ['bb']), entries)).toBeUndefined();
  });

  it('placementFor a ref in the same file', () => {
    expect(placementFor(ref('k', 'pp'), 'inside', 'src/App.vue', entries)).toEqual({ refId: 'pp', position: 'inside' });
    expect(placementFor(ref('k', 'bbroot', ['bb']), 'after', 'src/App.vue', entries)).toEqual({ refId: 'bb', position: 'after' });
    expect(placementFor(ref('k', 'pp'), 'before', null, entries)).toEqual({ refId: 'pp', position: 'before' });
  });

  it('rejects a placement in another file', () => {
    expect(placementFor(ref('k', 'other'), 'after', 'src/App.vue', entries)).toBeNull();
    expect(placementFor(ref('k', undefined, ['bb']), 'inside', null, entries)).toEqual({ refId: 'bb', position: 'after' });
  });

  it('siblingMove skips siblings of the same v-for and of other files', () => {
    const me = ref('m', 'a');
    const siblings = [node(ref('o', 'other')), node(ref('x1', 'li')), node(me), node(ref('x2', 'li')), node(ref('x3', 'li')), node(ref('z', 'b'))];
    expect(siblingMove(siblings, me, 'up', entries)).toEqual({ refId: 'li', position: 'before' });
    expect(siblingMove(siblings, me, 'down', entries)).toEqual({ refId: 'li', position: 'after' });
    const loop = [node(ref('l1', 'li')), node(ref('l2', 'li')), node(ref('l3', 'li'))];
    expect(siblingMove(loop, loop[1]!, 'up', entries)).toBeNull();
    expect(siblingMove([node(ref('o', 'other')), node(me)], me, 'up', entries)).toBeNull();
    expect(siblingMove([node(me)], me, 'down', entries)).toBeNull();
  });

  it('insertPlacement: inside a container, after a component use or a void tag', () => {
    expect(insertPlacement(ref('k', 'pp'), entries)).toEqual({ refId: 'pp', position: 'inside' });
    expect(insertPlacement(ref('k', 'bbroot', ['bb']), entries)).toEqual({ refId: 'bb', position: 'after' });
    expect(insertPlacement(ref('k', 'img'), entries)).toEqual({ refId: 'img', position: 'after' });
    expect(insertPlacement(null, entries)).toBeNull();
  });

  it('sampleKeyFor: the first node that uses the component, in document order', () => {
    const t: TreeNode[] = [{ ...node(ref('r', 'a')), children: [node(ref('p', 'pp')), node(ref('k1', 'bbroot', ['bb'])), node(ref('k2', 'bbroot', ['bb']))] }];
    expect(sampleKeyFor('BaseButton', t, entries)).toBe('k1');
    expect(sampleKeyFor('base-button', t, entries)).toBe('k1');
    expect(sampleKeyFor('Other', t, entries)).toBeNull();
  });

  it('a void tag is no container: a drop inside it is refused', () => {
    expect(containerId(ref('k', 'img'), entries)).toBeUndefined();
    expect(placementFor(ref('k', 'img'), 'inside', 'src/App.vue', entries)).toBeNull();
    expect(placementFor(ref('k', 'img'), 'after', 'src/App.vue', entries)).toEqual({ refId: 'img', position: 'after' });
  });

  it('fileUsages counts the uses of a component file', () => {
    expect(fileUsages('src/components/BaseButton.vue', entries)).toBe(2);
    expect(fileUsages('src/App.vue', entries)).toBe(0);
  });

  it('placementFor never puts anything inside a component root: it goes after the use', () => {
    const root = ref('bbn', 'bbroot', ['bb']);
    expect(placementFor(root, 'inside', null, entries)).toEqual({ refId: 'bb', position: 'after' });
    expect(placementFor(root, 'inside', 'src/App.vue', entries)).toEqual({ refId: 'bb', position: 'after' });
    expect(placementFor(root, 'inside', 'src/components/BaseButton.vue', entries)).toBeNull();
  });
});
