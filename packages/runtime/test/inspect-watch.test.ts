import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startRuntime } from '../src/index.js';
import { setupParent } from './helpers.js';

const KEY = 'paraaaaa#0';
let env: ReturnType<typeof setupParent>;
let stop: () => void;
const para = () => document.querySelector('p') as HTMLElement;
const inspected = () => env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === 'cf:inspected');

beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = '<style>p{color:blue}p:hover{color:red}</style>';
  document.body.innerHTML = '<p data-cf="paraaaaa">hi</p><i data-cf="otheraaa">x</i>';
  env = setupParent();
  stop = startRuntime({ token: 'tok', version: '1' });
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  env.post({ type: 'cf:inspect', key: KEY });
});
afterEach(() => {
  stop();
  env.restore();
  vi.useRealTimers();
});

it('re-sends cf:inspected (debounced) when the inspected element changes attributes', async () => {
  expect(inspected()).toHaveLength(1);
  para().setAttribute('class', 'a');
  para().setAttribute('class', 'a b');
  await vi.advanceTimersByTimeAsync(50);
  expect(inspected()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(100);
  expect(inspected()).toHaveLength(2);
  expect(inspected()[1]).toEqual(expect.objectContaining({ key: KEY, data: expect.objectContaining({ classes: ['a', 'b'] }) }));
});

it('re-sends on text and child changes', async () => {
  para().firstChild!.textContent = 'bye';
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(2);
  para().append(document.createElement('b'));
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(3);
});

it('re-sends when a stylesheet in the head changes (CSS hot update)', async () => {
  document.head.querySelector('style')!.textContent = 'p{color:green}';
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(2);
});

it('ignores its own forced-state marks', async () => {
  env.post({ type: 'cf:forceState', key: KEY, state: 'hover' });
  env.post({ type: 'cf:forceState', key: null, state: null });
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(1);
});

it('stops observing when the selection changes or on navigate', async () => {
  env.post({ type: 'cf:selectByKey', key: 'otheraaa#0' });
  para().setAttribute('class', 'x');
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(1);

  env.post({ type: 'cf:inspect', key: KEY });
  env.post({ type: 'cf:setMode', mode: 'navigate' });
  para().setAttribute('class', 'y');
  await vi.advanceTimersByTimeAsync(150);
  expect(inspected()).toHaveLength(2);
});
