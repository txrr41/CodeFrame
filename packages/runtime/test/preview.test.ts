import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPreview, isPreviewNode, type Preview } from '../src/preview.js';

type R = [number, number, number, number];
const rect = (el: Element, [x, y, width, height]: R) =>
  ((el as HTMLElement).getBoundingClientRect = () => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height }) as DOMRect);
const q = (s: string) => document.querySelector(s)!;
const node = () => document.querySelector('[data-cf-preview="node"]');
const KEYS: Record<string, string> = { 'a#0': '[data-cf=a]', 'b#0': '[data-cf=b]', 'm#0': '[data-cf=m]', 's#0': '[data-sample]' };
const byKey = (key: string) => (KEYS[key] ? document.querySelector(KEYS[key]!) : null);

let p: Preview;
beforeEach(() => {
  document.body.innerHTML = '<main data-cf="m"><p data-cf="a">A</p><p data-cf="b" data-v-123>B<span data-cf="x" data-cf-u-y>in</span></p></main>';
  p = createPreview(document, byKey);
});
afterEach(() => {
  p.dispose();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('preview', () => {
  it('move before: a copy before the reference, the original hidden', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    const first = q('main').children[0]!;
    expect(first.getAttribute('data-cf-preview')).toBe('node');
    expect(first.textContent).toBe('Bin');
    expect(first.hasAttribute('data-cf')).toBe(false);
    expect(q('[data-cf=b]').hasAttribute('data-cf-hidden')).toBe(true);
    expect(p.active()).toBe(true);
  });

  it('move inside: last child of the container', () => {
    p.show({ kind: 'move', key: 'a#0' }, { refKey: 'm#0', position: 'inside' });
    expect(q('main').lastElementChild!.getAttribute('data-cf-preview')).toBe('node');
  });

  it('strips every id in depth and keeps data-v', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'after' });
    const all = [node()!, ...node()!.querySelectorAll('*')];
    for (const el of all) for (const a of el.attributes) expect(a.name === 'data-cf' || a.name.startsWith('data-cf-u-')).toBe(false);
    expect(node()!.hasAttribute('data-v-123')).toBe(true);
  });

  it('insert element: the real tag with its text, after the reference', () => {
    p.show({ kind: 'insert', node: { type: 'element', tag: 'h2', text: 'Título' }, label: 'h2', sampleKey: null }, { refKey: 'a#0', position: 'after' });
    const next = q('[data-cf=a]').nextElementSibling!;
    expect(next.tagName).toBe('H2');
    expect(next.textContent).toBe('Título');
    expect(next.getAttribute('data-cf-preview')).toBe('node');
  });

  it('insert component with a visible sample: a copy of it without ids', () => {
    document.body.insertAdjacentHTML('beforeend', '<button data-sample data-cf-u-z class="btn">OK</button>');
    rect(q('[data-sample]'), [0, 0, 80, 30]);
    p.show({ kind: 'insert', node: { type: 'component', name: 'Btn', file: 'src/Btn.vue' }, label: 'Btn', sampleKey: 's#0' }, { refKey: 'a#0', position: 'after' });
    const n = node()!;
    expect(n.tagName).toBe('BUTTON');
    expect(n.classList.contains('btn')).toBe(true);
    expect(n.hasAttribute('data-cf-u-z')).toBe(false);
    expect(n.hasAttribute('data-sample')).toBe(true);
  });

  it('insert component without a sample, or with an invisible one: a box with the label', () => {
    p.show({ kind: 'insert', node: { type: 'component', name: 'Card', file: 'src/Card.vue' }, label: 'Card', sampleKey: null }, { refKey: 'a#0', position: 'after' });
    expect(node()!.textContent).toBe('Card');
    expect((node() as HTMLElement).style.minHeight).toBe('32px');
    document.body.insertAdjacentHTML('beforeend', '<i data-sample>x</i>');
    rect(q('[data-sample]'), [0, 0, 0, 0]);
    p.show({ kind: 'insert', node: { type: 'component', name: 'Card', file: 'src/Card.vue' }, label: 'Card', sampleKey: 's#0' }, { refKey: 'a#0', position: 'after' });
    expect(node()!.tagName).not.toBe('I');
    expect(node()!.textContent).toBe('Card');
  });

  it('a second show replaces the first and unhides the old original', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.show({ kind: 'insert', node: { type: 'element', tag: 'p', text: 'x' }, label: 'p', sampleKey: null }, { refKey: 'a#0', position: 'after' });
    expect(document.querySelectorAll('[data-cf-preview="node"]').length).toBe(1);
    expect(q('[data-cf=b]').hasAttribute('data-cf-hidden')).toBe(false);
  });

  it('end(false) restores the page', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.end(false);
    expect(node()).toBeNull();
    expect(document.querySelector('[data-cf-hidden]')).toBeNull();
    expect(p.active()).toBe(false);
  });

  it('end(true) keeps the preview until the page changes', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.end(true);
    expect(node()).not.toBeNull();
    p.appChanged();
    expect(node()).toBeNull();
    expect(document.querySelector('[data-cf-hidden]')).toBeNull();
  });

  it('end(true) expires after 2000 ms', () => {
    vi.useFakeTimers();
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.end(true);
    vi.advanceTimersByTime(1999);
    expect(node()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(node()).toBeNull();
  });

  it('appChanged leaves an active preview alone', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.appChanged();
    expect(node()).not.toBeNull();
  });

  it('holds while the pointer is inside the preview rect', () => {
    expect(p.holds(50, 10)).toBe(false);
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    rect(node()!, [0, 0, 100, 30]);
    expect(p.holds(50, 10)).toBe(true);
    expect(p.holds(50, 40)).toBe(false);
  });

  it('an unknown refKey shows nothing and hides nothing', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'zz#0', position: 'before' });
    expect(node()).toBeNull();
    expect(q('[data-cf=b]').hasAttribute('data-cf-hidden')).toBe(false);
    expect(p.active()).toBe(false);
  });

  it('dispose removes the node, the marker and the style sheet', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    expect(document.querySelector('style[data-cf-preview="sheet"]')).not.toBeNull();
    p.dispose();
    expect(node()).toBeNull();
    expect(document.querySelector('[data-cf-hidden]')).toBeNull();
    expect(document.querySelector('style[data-cf-preview="sheet"]')).toBeNull();
  });

  it('isPreviewNode: the node, its descendants and the sheet', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    expect(isPreviewNode(node()!)).toBe(true);
    expect(isPreviewNode(node()!.querySelector('span')!)).toBe(true);
    expect(isPreviewNode(node()!.firstChild!)).toBe(true);
    expect(isPreviewNode(document.querySelector('style[data-cf-preview="sheet"]')!)).toBe(true);
    expect(isPreviewNode(q('[data-cf=a]'))).toBe(false);
  });
});

describe('preview without a slot', () => {
  it('a move with no slot keeps the original hidden and shows no copy', () => {
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'before' });
    p.show({ kind: 'move', key: 'b#0' }, null);
    expect(node()).toBeNull();
    expect(q('[data-cf=b]').hasAttribute('data-cf-hidden')).toBe(true);
    expect(p.holds(0, 0)).toBe(false);
    p.end(false);
    expect(q('[data-cf=b]').hasAttribute('data-cf-hidden')).toBe(false);
  });
  it('an insert with no slot shows nothing', () => {
    p.show({ kind: 'insert', node: { type: 'element', tag: 'p', text: 'x' }, label: 'p', sampleKey: null }, null);
    expect(node()).toBeNull();
  });
  it('slot() is the slot shown, or null', () => {
    expect(p.slot()).toBeNull();
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'after' });
    expect(p.slot()).toEqual({ refKey: 'a#0', position: 'after' });
    p.end(false);
    expect(p.slot()).toBeNull();
  });
  it('tells the page layout changed on show and on every clear', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    p.dispose();
    p = createPreview(document, byKey, onChange);
    p.show({ kind: 'move', key: 'b#0' }, { refKey: 'a#0', position: 'after' });
    expect(onChange).toHaveBeenCalledTimes(1);
    p.end(true);
    vi.advanceTimersByTime(2000);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
