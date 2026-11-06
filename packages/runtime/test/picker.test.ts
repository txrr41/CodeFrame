import { afterEach, beforeEach, expect, it } from 'vitest';
import { createBridge } from '../src/bridge.js';
import { createPicker } from '../src/picker.js';
import { click, setupParent, submit } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let bridge: ReturnType<typeof createBridge>;
let picker: ReturnType<typeof createPicker>;
let link: HTMLAnchorElement;
let form: HTMLFormElement;

beforeEach(() => {
  document.body.innerHTML =
    '<a id="l" data-cf="linkaaa" href="#x">go</a><form data-cf="formaaa"><button data-cf="buttonn">ok</button></form>';
  env = setupParent();
  let pickerRef: ReturnType<typeof createPicker> | undefined;
  bridge = createBridge(window, 'tok', {
    onSelectByKey: (key) => pickerRef?.selectByKey(key),
    onClearHover: () => pickerRef?.clearHover(),
  });
  picker = pickerRef = createPicker(window, bridge);
  link = document.getElementById('l') as HTMLAnchorElement;
  form = document.querySelector('form') as HTMLFormElement;
});
afterEach(() => {
  picker.dispose();
  bridge.dispose();
  env.restore();
});

it('edit mode swallows clicks', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  const ev = click(link);
  expect(ev.defaultPrevented).toBe(true);
  expect(env.parentPost).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'cf:select', node: { key: 'linkaaa#0', ownId: 'linkaaa', useIds: [] } }),
    'vscode-webview://abc',
  );
});

it('navigate mode passes clicks', () => {
  env.hello();
  expect(click(link).defaultPrevented).toBe(false);
  expect(env.parentPost).toHaveBeenCalledTimes(1); // only cf:ready
});

it('blocks form submit in edit mode', () => {
  env.hello();
  bridge.setMode('edit');
  expect(submit(form).defaultPrevented).toBe(true);
});

it('does not block submit in navigate mode', () => {
  env.hello();
  expect(submit(form).defaultPrevented).toBe(false);
});

it('does nothing before hello even in edit mode', () => {
  bridge.setMode('edit');
  expect(click(link).defaultPrevented).toBe(false);
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('sends hover on pointermove in edit mode, once per element', () => {
  env.hello();
  bridge.setMode('edit');
  link.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
  link.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
  const hovers = env.parentPost.mock.calls.filter((c) => c[0].type === 'cf:hover');
  expect(hovers).toHaveLength(1);
  expect(hovers[0][0].node.key).toBe('linkaaa#0');
});

it('selects by key and reports its rect; clearHover clears', () => {
  env.hello();
  env.post({ type: 'cf:selectByKey', key: 'linkaaa#0' });
  expect(env.parentPost).toHaveBeenCalledWith(
    { type: 'cf:rect', key: 'linkaaa#0', rect: { x: 0, y: 0, width: 0, height: 0 } },
    'vscode-webview://abc',
  );
  bridge.setMode('edit');
  link.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
  env.post({ type: 'cf:clearHover' });
  expect(env.parentPost).toHaveBeenLastCalledWith({ type: 'cf:hover', node: null }, 'vscode-webview://abc');
});
