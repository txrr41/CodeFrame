import { beforeEach, describe, expect, it } from 'vitest';
import { keyOf, readIds } from '../src/ids.js';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('readIds', () => {
  it('resolves use-site id when attrs do not fall through', () => {
    const el = document.createElement('div');
    Object.assign(el, {
      __vnode: { props: { 'data-cf': 'own0001' } },
      __vueParentComponent: { subTree: { el }, vnode: { props: { 'data-cf': 'use0001' } }, parent: null },
    });
    expect(readIds(el)).toEqual({ ownId: 'own0001', useIds: ['use0001'] });
  });

  it('orders use ids from outermost to innermost', () => {
    const el = document.createElement('div');
    const outer = { subTree: { el }, vnode: { props: { 'data-cf': 'outer01' } }, parent: null };
    const inner = { subTree: { el }, vnode: { props: { 'data-cf': 'inner01' } }, parent: outer };
    Object.assign(el, { __vnode: { props: {} }, __vueParentComponent: inner });
    expect(readIds(el)).toEqual({ ownId: undefined, useIds: ['outer01', 'inner01'] });
  });

  it('stops climbing when the component root is another element', () => {
    const el = document.createElement('div');
    const other = document.createElement('div');
    Object.assign(el, {
      __vueParentComponent: { subTree: { el: other }, vnode: { props: { 'data-cf': 'use0001' } }, parent: null },
    });
    expect(readIds(el).useIds).toEqual([]);
  });

  it('falls back to the attribute without vue internals', () => {
    const el = document.createElement('div');
    el.setAttribute('data-cf', 'attr001');
    expect(readIds(el)).toEqual({ ownId: 'attr001', useIds: [] });
  });

  it('does not trust the attribute on a component root', () => {
    const el = document.createElement('div');
    el.setAttribute('data-cf', 'use0001');
    Object.assign(el, {
      __vnode: { props: {} },
      __vueParentComponent: { subTree: { el }, vnode: { props: { 'data-cf': 'use0001' } }, parent: null },
    });
    expect(readIds(el).ownId).toBeUndefined();
  });
});

describe('keyOf', () => {
  it('keys repeated ids by order', () => {
    document.body.innerHTML =
      '<ul><li data-cf="aaaaaaa"></li><li data-cf="aaaaaaa"></li><li data-cf="aaaaaaa"></li></ul>';
    const lis = [...document.querySelectorAll('li')];
    expect(lis.map(keyOf)).toEqual(['aaaaaaa#0', 'aaaaaaa#1', 'aaaaaaa#2']);
  });

  it('uses the first use id when there is no own id', () => {
    const el = document.createElement('div');
    document.body.append(el);
    Object.assign(el, {
      __vnode: { props: {} },
      __vueParentComponent: { subTree: { el }, vnode: { props: { 'data-cf': 'use0001' } }, parent: null },
    });
    expect(keyOf(el)).toBe('use0001#0');
  });
});
