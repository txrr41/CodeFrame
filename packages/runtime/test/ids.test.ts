import { beforeEach, describe, expect, it } from 'vitest';
import { isIdAttribute, keyOf, readIds } from '../src/ids.js';

// The behaviour with real Vue fall-through is covered in vue-real.test.ts; these are the DOM rules.

beforeEach(() => {
  document.body.innerHTML = '';
});

const el = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

describe('readIds', () => {
  it('reads the own id from data-cf', () => {
    expect(readIds(el('<div data-cf="own0001"></div>'))).toEqual({ ownId: 'own0001', useIds: [] });
  });

  it('without Vue internals, orders use ids by reversed attribute order (outermost first)', () => {
    // Vue merges fall-through attributes after the root's own: the innermost use comes first.
    const e = el('<div data-cf="own0001" data-cf-u-inner01 data-cf-u-outer01></div>');
    expect(readIds(e)).toEqual({ ownId: 'own0001', useIds: ['outer01', 'inner01'] });
  });

  it('with Vue internals, orders use ids by the instance chain, outermost first', () => {
    const e = el('<div data-cf="own0001" data-cf-u-outer01 data-cf-u-inner01></div>');
    const outer = { subTree: { el: e }, vnode: { props: { 'data-cf-u-outer01': '' } }, parent: null };
    const inner = { subTree: { el: e }, vnode: { props: { 'data-cf-u-inner01': '', 'data-cf-u-outer01': '' } }, parent: outer };
    Object.assign(e, { __vueParentComponent: inner });
    expect(readIds(e)).toEqual({ ownId: 'own0001', useIds: ['outer01', 'inner01'] });
  });

  it('stops climbing when the component root is another element', () => {
    const e = el('<div data-cf-u-use0001></div>');
    const other = document.createElement('div');
    Object.assign(e, { __vueParentComponent: { subTree: { el: other }, vnode: { props: { 'data-cf-u-zzzzzzz': '' } }, parent: null } });
    expect(readIds(e).useIds).toEqual(['use0001']);
  });

  it('ignores use ids in vnode props that are not on the element', () => {
    const e = el('<div data-cf-u-use0001></div>');
    Object.assign(e, { __vueParentComponent: { subTree: { el: e }, vnode: { props: { 'data-cf-u-gone001': '', 'data-cf-u-use0001': '' } }, parent: null } });
    expect(readIds(e)).toEqual({ ownId: undefined, useIds: ['use0001'] });
  });

  it('puts ids forwarded outside the root chain ($attrs) before the chain ones', () => {
    const e = el('<input data-cf="own0001" data-cf-u-fwd0001 data-cf-u-root001>');
    Object.assign(e, { __vueParentComponent: { subTree: { el: e }, vnode: { props: { 'data-cf-u-root001': '' } }, parent: null } });
    expect(readIds(e).useIds).toEqual(['fwd0001', 'root001']);
  });
});

describe('isIdAttribute', () => {
  it('matches data-cf and data-cf-u-*, nothing else', () => {
    expect(isIdAttribute('data-cf')).toBe(true);
    expect(isIdAttribute('data-cf-u-abc1234')).toBe(true);
    expect(isIdAttribute('data-cfx')).toBe(false);
    expect(isIdAttribute('class')).toBe(false);
    expect(isIdAttribute(null)).toBe(false);
  });
});

describe('keyOf', () => {
  it('keys repeated ids by order', () => {
    document.body.innerHTML = '<ul><li data-cf="aaaaaaa"></li><li data-cf="aaaaaaa"></li><li data-cf="aaaaaaa"></li></ul>';
    const lis = [...document.querySelectorAll('li')];
    expect(lis.map(keyOf)).toEqual(['aaaaaaa#0', 'aaaaaaa#1', 'aaaaaaa#2']);
  });

  it('uses the outermost use id when there is no own id', () => {
    const e = el('<div data-cf-u-inner01 data-cf-u-outer01></div>');
    expect(keyOf(e)).toBe('outer01#0');
  });
});

import { isRelevantMutation as _isRel } from '../src/ids.js';
it('ignores the generated <style data-cf-force> insert/remove', () => {
  const s = document.createElement('style');
  s.setAttribute('data-cf-force', '');
  const rec = (added: Node[], removed: Node[]) =>
    ({ type: 'childList', addedNodes: added, removedNodes: removed }) as unknown as MutationRecord;
  expect(_isRel(rec([s], []))).toBe(false);
  expect(_isRel(rec([], [s]))).toBe(false);
  expect(_isRel(rec([document.createElement('div'), s], []))).toBe(true);
});

it('ignores the preview nodes coming and going', () => {
  const rec = (added: Node[], removed: Node[]) =>
    ({ type: 'childList', addedNodes: added, removedNodes: removed }) as unknown as MutationRecord;
  const node = document.createElement('div');
  node.setAttribute('data-cf-preview', 'node');
  const sheet = document.createElement('style');
  sheet.setAttribute('data-cf-preview', 'sheet');
  expect(_isRel(rec([node], []))).toBe(false);
  expect(_isRel(rec([], [node, sheet]))).toBe(false);
  expect(_isRel(rec([node, document.createElement('p')], []))).toBe(true);
});
