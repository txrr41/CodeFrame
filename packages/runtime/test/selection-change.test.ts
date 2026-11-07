import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBridge } from '../src/bridge.js';
import { createPicker } from '../src/picker.js';
import { click, setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let bridge: ReturnType<typeof createBridge>;
let picker: ReturnType<typeof createPicker>;
const onChange = vi.fn();

beforeEach(() => {
  onChange.mockClear();
  document.body.innerHTML = '<p data-cf="paraaaaa">hi</p>';
  env = setupParent();
  bridge = createBridge(window, 'tok');
  picker = createPicker(window, bridge, onChange);
});
afterEach(() => {
  picker.dispose();
  bridge.dispose();
  env.restore();
});

it('fires on selectByKey', () => {
  picker.selectByKey('paraaaaa#0');
  expect(onChange).toHaveBeenCalledTimes(1);
});

it('fires on click selection', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  click(document.querySelector('p')!);
  expect(onChange).toHaveBeenCalledTimes(1);
});
