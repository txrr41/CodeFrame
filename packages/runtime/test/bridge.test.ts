import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBridge } from '../src/bridge.js';
import { setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let bridge: ReturnType<typeof createBridge>;

beforeEach(() => {
  document.body.innerHTML = '';
  env = setupParent();
  bridge = createBridge(window, 'tok');
});
afterEach(() => {
  bridge.dispose();
  env.restore();
});

it('starts in navigate mode', () => {
  expect(bridge.getMode()).toBe('navigate');
});

it('ignores messages before a valid hello', () => {
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(bridge.getMode()).toBe('navigate');
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('rejects hello with wrong token', () => {
  env.post({ type: 'cf:hello', token: 'x' });
  expect(env.parentPost).not.toHaveBeenCalled();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(bridge.getMode()).toBe('navigate');
});

it('rejects hello that does not come from the parent window', () => {
  env.post({ type: 'cf:hello', token: 'tok' }, 'https://evil.test', window);
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('answers hello with ready, targeted at the hello origin', () => {
  env.hello();
  expect(env.parentPost).toHaveBeenCalledWith({ type: 'cf:ready', token: 'tok' }, 'vscode-webview://abc');
});

it('applies setMode after hello and ignores other origins afterwards', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(bridge.getMode()).toBe('edit');
  env.post({ type: 'cf:setMode', mode: 'navigate' }, 'https://evil.test');
  expect(bridge.getMode()).toBe('edit');
});

it('ignores malformed messages', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'weird' });
  env.post(null);
  env.post('cf:setMode');
  expect(bridge.getMode()).toBe('navigate');
});

it('rejects a hello whose origin is "null"', () => {
  env.post({ type: 'cf:hello', token: 'tok' }, 'null');
  expect(env.parentPost).not.toHaveBeenCalled();
});

it('pins the first origin and ignores a hello from another one', () => {
  env.hello();
  env.post({ type: 'cf:hello', token: 'tok' }, 'https://other.test');
  expect(env.parentPost).toHaveBeenCalledTimes(1);
  env.post({ type: 'cf:setMode', mode: 'edit' }, 'https://other.test');
  expect(bridge.getMode()).toBe('navigate');
});

it('dropProbe is validated and only handled after hello in edit mode', () => {
  const onDropProbe = vi.fn();
  const env = setupParent();
  const b = createBridge(window, 'tok', { onDropProbe });
  const probe = { type: 'cf:dropProbe', probe: 1, x: 2, y: 3, dragKey: null };
  env.post(probe);
  env.hello();
  env.post(probe);
  b.setMode('edit');
  env.post({ ...probe, x: Infinity });
  env.post({ ...probe, dragKey: 5 });
  expect(onDropProbe).not.toHaveBeenCalled();
  env.post(probe);
  expect(onDropProbe).toHaveBeenCalledWith(1, 2, 3, null);
  b.dispose();
  env.restore();
});

it('preview messages are validated and only handled after hello in edit mode', () => {
  const onPreview = vi.fn();
  const onPreviewEnd = vi.fn();
  const env = setupParent();
  const b = createBridge(window, 'tok', { onPreview, onPreviewEnd });
  const move = { type: 'cf:preview', source: { kind: 'move', key: 'k#0' }, slot: { refKey: 'r#0', position: 'before' } };
  env.post(move);
  env.hello();
  env.post(move);
  expect(onPreview).not.toHaveBeenCalled();
  b.setMode('edit');
  const insert = (node: unknown, sampleKey: unknown = null) => ({ type: 'cf:preview', source: { kind: 'insert', node, label: 'L', sampleKey }, slot: { refKey: 'r#0', position: 'inside' } });
  env.post({ ...move, slot: { refKey: 'r#0', position: 'over' } });
  env.post({ ...move, slot: { refKey: 3, position: 'after' } });
  env.post(insert({ type: 'element', tag: 'script', text: null }));
  env.post(insert({ type: 'element', tag: 'p', text: 4 }));
  env.post(insert({ type: 'element', tag: 'p', text: null }, 3));
  env.post({ type: 'cf:previewEnd', keep: 'yes' });
  expect(onPreview).not.toHaveBeenCalled();
  expect(onPreviewEnd).not.toHaveBeenCalled();
  for (const position of ['before', 'after', 'inside']) env.post({ ...move, slot: { refKey: 'r#0', position } });
  env.post(insert({ type: 'element', tag: 'p', text: 'x' }));
  env.post(insert({ type: 'component', name: 'Card', file: 'src/Card.vue' }, 's#0'));
  env.post(insert({ type: 'component', name: 'v-btn', file: null }));
  expect(onPreview).toHaveBeenCalledTimes(6);
  expect(onPreview).toHaveBeenNthCalledWith(1, { kind: 'move', key: 'k#0' }, { refKey: 'r#0', position: 'before' });
  expect(onPreview).toHaveBeenNthCalledWith(5, { kind: 'insert', node: { type: 'component', name: 'Card', file: 'src/Card.vue' }, label: 'L', sampleKey: 's#0' }, { refKey: 'r#0', position: 'inside' });
  env.post({ type: 'cf:previewEnd', keep: true });
  expect(onPreviewEnd).toHaveBeenCalledWith(true);
  b.setMode('navigate');
  env.post({ type: 'cf:previewEnd', keep: false });
  expect(onPreviewEnd).toHaveBeenLastCalledWith(false);
  b.dispose();
  env.restore();
});
