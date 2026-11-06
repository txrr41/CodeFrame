import { expect, it, vi } from 'vitest';
import { startRuntime } from '../src/index.js';
import { setupParent } from './helpers.js';

it('does not let frequent attribute changes starve cf:tree, and ignores unrelated attributes', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="d" data-cf="divaaaa"></div>';
  const env = setupParent();
  startRuntime({ token: 'tok', version: '1' });
  env.hello();
  const trees = () => env.parentPost.mock.calls.filter((c) => c[0].type === 'cf:tree').length;
  expect(trees()).toBe(1); // sent on ready

  const d = document.getElementById('d')!;
  for (let i = 0; i < 20; i++) {
    d.setAttribute('class', `c${i}`); // unrelated attribute: must not schedule a tree
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(trees()).toBe(1);

  for (let i = 0; i < 12; i++) {
    d.setAttribute('data-cf', i % 2 ? 'divaaaa' : 'divbbbb'); // changes faster than the 150 ms debounce
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(trees()).toBeGreaterThanOrEqual(3); // max wait 500 ms over 1200 ms
  env.restore();
  vi.useRealTimers();
});
