import { afterEach, beforeEach, expect, it } from 'vitest';
import { dropSlotAt } from '../src/drop.js';

type R = [number, number, number, number];
const rect = (el: Element, [x, y, width, height]: R) =>
  (el as HTMLElement).getBoundingClientRect = () => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height }) as DOMRect;
const keyOf = (el: Element) => (el.getAttribute('data-cf') ? `${el.getAttribute('data-cf')}#0` : null);
const q = (s: string) => document.querySelector(s)!;
/** Stubs elementsFromPoint: the given elements, innermost first. */
const hit = (...els: Element[]) => ((document as unknown as { elementsFromPoint: unknown }).elementsFromPoint = () => els);

beforeEach(() => {
  document.body.innerHTML =
    '<div data-cf="list"><p data-cf="p1">a</p><p data-cf="p2">b</p><p data-cf="p3">c</p></div>';
  rect(q('[data-cf=list]'), [0, 0, 100, 90]);
  rect(q('[data-cf=p1]'), [0, 0, 100, 30]);
  rect(q('[data-cf=p2]'), [0, 30, 100, 30]);
  rect(q('[data-cf=p3]'), [0, 60, 100, 30]);
});
afterEach(() => {
  document.body.innerHTML = '';
  delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
});

it('top half of the second item gives before it, with a 2px line on its top edge', () => {
  hit(q('[data-cf=p2]'), q('[data-cf=list]'), document.body);
  expect(dropSlotAt(document, 50, 35, null, keyOf)).toEqual({
    refKey: 'p2#0',
    position: 'before',
    line: { x: 0, y: 30, width: 100, height: 2 },
  });
});

it('bottom half gives after, with the line on the bottom edge', () => {
  hit(q('[data-cf=p2]'));
  expect(dropSlotAt(document, 50, 55, null, keyOf)).toEqual({
    refKey: 'p2#0',
    position: 'after',
    line: { x: 0, y: 58, width: 100, height: 2 },
  });
});

it('a flex row parent uses the x axis and a vertical line', () => {
  (q('[data-cf=list]') as HTMLElement).style.display = 'flex';
  (q('[data-cf=list]') as HTMLElement).style.flexDirection = 'row';
  rect(q('[data-cf=p1]'), [0, 0, 40, 90]);
  rect(q('[data-cf=p2]'), [40, 0, 40, 90]);
  hit(q('[data-cf=p2]'));
  expect(dropSlotAt(document, 45, 10, null, keyOf)).toEqual({
    refKey: 'p2#0',
    position: 'before',
    line: { x: 40, y: 0, width: 2, height: 90 },
  });
  expect(dropSlotAt(document, 75, 10, null, keyOf)).toMatchObject({ refKey: 'p2#0', position: 'after' });
});

it('an empty section gives inside with its own rect', () => {
  document.body.innerHTML = '<section data-cf="s"></section>';
  rect(q('section'), [0, 0, 100, 100]);
  hit(q('section'));
  expect(dropSlotAt(document, 50, 50, null, keyOf)).toEqual({
    refKey: 's#0',
    position: 'inside',
    line: { x: 0, y: 0, width: 100, height: 100 },
  });
  // Near the edge: before/after instead.
  expect(dropSlotAt(document, 50, 5, null, keyOf)).toMatchObject({ position: 'before' });
});

it('a point in the gap between children picks the nearest child', () => {
  rect(q('[data-cf=p1]'), [0, 0, 100, 20]);
  rect(q('[data-cf=p2]'), [0, 40, 100, 20]);
  rect(q('[data-cf=p3]'), [0, 70, 100, 20]);
  hit(q('[data-cf=list]'));
  expect(dropSlotAt(document, 50, 25, null, keyOf)).toMatchObject({ refKey: 'p1#0', position: 'after' });
  expect(dropSlotAt(document, 50, 35, null, keyOf)).toMatchObject({ refKey: 'p2#0', position: 'before' });
});

it('the dragged element and its descendants are never the target', () => {
  document.body.innerHTML =
    '<div data-cf="list"><div data-cf="d"><span data-cf="in">x</span></div><p data-cf="p2">b</p></div>';
  rect(q('[data-cf=list]'), [0, 0, 100, 60]);
  rect(q('[data-cf=d]'), [0, 0, 100, 30]);
  rect(q('[data-cf=in]'), [0, 0, 50, 30]);
  rect(q('[data-cf=p2]'), [0, 30, 100, 30]);
  hit(q('[data-cf=in]'), q('[data-cf=d]'), q('[data-cf=list]'));
  const slot = dropSlotAt(document, 10, 10, q('[data-cf=d]'), keyOf);
  expect(slot).toMatchObject({ refKey: 'p2#0', position: 'before' });
});

it('img never receives inside', () => {
  document.body.innerHTML = '<img data-cf="i">';
  rect(q('img'), [0, 0, 100, 100]);
  hit(q('img'));
  expect(dropSlotAt(document, 50, 50, null, keyOf)?.position).toBe('after');
  expect(dropSlotAt(document, 50, 30, null, keyOf)?.position).toBe('before');
});

it('returns null when nothing with an id is under the point', () => {
  hit(document.body);
  expect(dropSlotAt(document, 5, 5, null, keyOf)).toBeNull();
});

it('flattens untagged wrappers when looking for children', () => {
  document.body.innerHTML = '<div data-cf="l"><div><p data-cf="a">a</p></div></div>';
  rect(q('[data-cf=l]'), [0, 0, 100, 100]);
  rect(q('[data-cf=a]'), [0, 0, 100, 20]);
  hit(q('[data-cf=l]'));
  expect(dropSlotAt(document, 50, 80, null, keyOf)).toMatchObject({ refKey: 'a#0', position: 'after' });
});

it('a one-column grid picks the card under the point, with a horizontal line', () => {
  (q('[data-cf=list]') as HTMLElement).style.display = 'grid';
  hit(q('[data-cf=list]'));
  expect(dropSlotAt(document, 50, 80, null, keyOf)).toEqual({ refKey: 'p3#0', position: 'after', line: { x: 0, y: 88, width: 100, height: 2 } });
});

it('a wrapping row picks the nearest child on the second line', () => {
  (q('[data-cf=list]') as HTMLElement).style.display = 'flex';
  rect(q('[data-cf=p1]'), [0, 0, 50, 30]);
  rect(q('[data-cf=p2]'), [50, 0, 50, 30]);
  rect(q('[data-cf=p3]'), [0, 40, 50, 30]);
  hit(q('[data-cf=list]'));
  expect(dropSlotAt(document, 40, 60, null, keyOf)).toMatchObject({ refKey: 'p3#0', position: 'after', line: { x: 0, y: 68, width: 50, height: 2 } });
});
