import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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

it.each(['auxclick', 'mousedown', 'pointerdown'])('edit mode swallows %s, navigate mode does not', (type) => {
  env.hello();
  const fire = () => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true });
    link.dispatchEvent(ev);
    return ev;
  };
  expect(fire().defaultPrevented).toBe(false);
  bridge.setMode('edit');
  expect(fire().defaultPrevented).toBe(true);
});

it('does not rescan the document on pointer events once keys are cached', () => {
  env.hello();
  bridge.setMode('edit');
  click(link); // builds the cache
  const spy = vi.spyOn(document, 'querySelectorAll');
  for (const el of [link, form, form.querySelector('button')!, link]) {
    el.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
  }
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
});

it('refreshes cached keys after the DOM changes', async () => {
  env.hello();
  bridge.setMode('edit');
  click(link);
  document.body.insertAdjacentHTML('beforeend', '<p id="n" data-cf="newaaaa">x</p>');
  await new Promise((r) => setTimeout(r, 0));
  document.getElementById('n')!.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
  const last = env.parentPost.mock.calls.filter((c) => c[0].type === 'cf:hover').at(-1)![0];
  expect(last.node.key).toBe('newaaaa#0');
});

it('sends rect null for the selected key when the element is removed', async () => {
  env.hello();
  bridge.setMode('edit');
  click(link);
  link.remove();
  await new Promise((r) => setTimeout(r, 80));
  expect(env.parentPost).toHaveBeenCalledWith(
    { type: 'cf:rect', key: 'linkaaa#0', rect: null },
    'vscode-webview://abc',
  );
});
