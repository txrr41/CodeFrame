import { afterEach, expect, it } from 'vitest';
import { startRuntime } from '../src/index.js';
import { setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent> | undefined;
afterEach(() => env?.restore());

it('does nothing outside an iframe (top window)', () => {
  startRuntime({ token: 'tok', version: '1' });
  env = setupParent();
  env.hello();
  // Not started at top level, so nobody answers the hello.
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('starts once inside an iframe, even when called twice', () => {
  env = setupParent();
  startRuntime({ token: 'tok', version: '1' });
  startRuntime({ token: 'tok', version: '1' });
  env.hello();
  expect(env.parentPost.mock.calls.filter((c) => c[0].type === 'cf:ready')).toHaveLength(1);
});
