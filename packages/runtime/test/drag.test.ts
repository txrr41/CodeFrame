import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBridge } from '../src/bridge.js';
import { createPicker } from '../src/picker.js';
import { createDragger } from '../src/drag.js';
import { setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let bridge: ReturnType<typeof createBridge>;
let picker: ReturnType<typeof createPicker>;
let dragger: ReturnType<typeof createDragger>;
let selectedEl: Element | null;

const rect = (el: Element, x: number, y: number, width: number, height: number) =>
  ((el as HTMLElement).getBoundingClientRect = () => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height }) as DOMRect);
const q = (s: string) => document.querySelector(s)!;
const mouse = (type: string, target: Element | Window, x: number, y: number, init: MouseEventInit = {}) => {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init });
  target.dispatchEvent(ev);
  return ev;
};
const sent = (t: string) => env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === t);

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div data-cf="list"><p data-cf="p1">a</p><p data-cf="p2">b</p></div>';
  rect(q('[data-cf=list]'), 0, 0, 100, 100);
  rect(q('[data-cf=p1]'), 0, 0, 100, 40);
  rect(q('[data-cf=p2]'), 0, 50, 100, 40);
  (document as unknown as { elementsFromPoint: unknown }).elementsFromPoint = () => [q('[data-cf=p2]'), q('[data-cf=list]')];
  env = setupParent();
  bridge = createBridge(window, 'tok');
  picker = createPicker(window, bridge);
  selectedEl = q('[data-cf=p1]');
  dragger = createDragger(window, bridge, { selected: () => selectedEl, keyOf: (el) => picker.keyOf(el), isEditing: () => false });
});
afterEach(() => {
  dragger.dispose();
  picker.dispose();
  bridge.dispose();
  env.restore();
  vi.useRealTimers();
  delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
});
const edit = () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  env.parentPost.mockClear();
};

it('dragging past 4px sends dragOver, pointerup sends drop and swallows the click', async () => {
  edit();
  const p1 = q('[data-cf=p1]');
  mouse('pointerdown', p1, 10, 10);
  mouse('pointermove', window, 10, 53);
  await vi.advanceTimersByTimeAsync(20);
  const slot = { refKey: 'p2#0', position: 'before', line: { x: 0, y: 50, width: 100, height: 2 } };
  expect(sent('cf:dragOver').at(-1)).toEqual({ type: 'cf:dragOver', key: 'p1#0', slot });
  mouse('pointerup', window, 10, 53);
  expect(sent('cf:drop')).toEqual([{ type: 'cf:drop', key: 'p1#0', slot }]);
  const click = mouse('click', p1, 10, 53);
  expect(click.defaultPrevented).toBe(true);
  expect(sent('cf:select')).toEqual([]);
});

it('moving only 2px is a normal click that selects', () => {
  edit();
  const p1 = q('[data-cf=p1]');
  mouse('pointerdown', p1, 10, 10);
  mouse('pointermove', window, 12, 10);
  mouse('pointerup', window, 12, 10);
  mouse('click', p1, 12, 10);
  expect(sent('cf:dragOver')).toEqual([]);
  expect(sent('cf:drop')).toEqual([]);
  expect(sent('cf:select')).toHaveLength(1);
});

it('Esc cancels the drag', async () => {
  edit();
  mouse('pointerdown', q('[data-cf=p1]'), 10, 10);
  mouse('pointermove', window, 10, 53);
  await vi.advanceTimersByTimeAsync(20);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(sent('cf:dragOver').at(-1)).toEqual({ type: 'cf:dragOver', key: 'p1#0', slot: null });
  mouse('pointerup', window, 10, 53);
  expect(sent('cf:drop')).toEqual([]);
});

it('does nothing in navigate mode', async () => {
  env.hello();
  env.parentPost.mockClear();
  mouse('pointerdown', q('[data-cf=p1]'), 10, 10);
  mouse('pointermove', window, 10, 53);
  await vi.advanceTimersByTimeAsync(20);
  mouse('pointerup', window, 10, 53);
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('ignores pointerdown outside the selected element', async () => {
  edit();
  mouse('pointerdown', q('[data-cf=p2]'), 10, 53);
  mouse('pointermove', window, 10, 90);
  await vi.advanceTimersByTimeAsync(20);
  expect(sent('cf:dragOver')).toEqual([]);
});
