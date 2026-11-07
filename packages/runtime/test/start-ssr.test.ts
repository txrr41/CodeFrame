// @vitest-environment node
import { expect, it } from 'vitest';
import { startRuntime } from '../src/index.js';

it('is a no-op without window (SSR)', () => {
  expect(typeof window).toBe('undefined');
  expect(() => startRuntime({ token: 'tok', version: '1' })).not.toThrow();
});
