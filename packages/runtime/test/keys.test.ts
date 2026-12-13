import { afterEach, beforeEach, expect, it } from 'vitest';
import { createBridge } from '../src/bridge.js';
import { createKeyForwarder } from '../src/keys.js';
import { setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let bridge: ReturnType<typeof createBridge>;
let stop: () => void;

beforeEach(() => {
  document.body.innerHTML = '<input id="i"><div id="ce" contenteditable="true"></div><p id="p">x</p>';
  env = setupParent();
  bridge = createBridge(window, 'tok');
  stop = createKeyForwarder(window, bridge);
});
afterEach(() => {
  stop();
  bridge.dispose();
  env.restore();
});

const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.getElementById('p')!) => {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(ev);
  return ev;
};
const keys = () => env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === 'cf:key');

it('forwards nothing before the hello', () => {
  press('e');
  expect(keys()).toEqual([]);
});

it('in edit mode forwards Esc and E and prevents their default', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(press('Escape').defaultPrevented).toBe(true);
  expect(press('E').defaultPrevented).toBe(true);
  expect(keys()).toEqual([
    { type: 'cf:key', key: 'Escape' },
    { type: 'cf:key', key: 'e' },
  ]);
});

it('in navigate mode forwards only E, without preventing the default', () => {
  env.hello();
  expect(press('Escape').defaultPrevented).toBe(false);
  expect(press('e').defaultPrevented).toBe(false);
  expect(keys()).toEqual([{ type: 'cf:key', key: 'e' }]);
});

it('ignores typing, key repeat and modifiers', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  const typed = press('e', {}, document.getElementById('i')!);
  press('e', {}, document.getElementById('ce')!);
  press('Escape', {}, document.getElementById('i')!);
  press('e', { repeat: true });
  press('e', { ctrlKey: true });
  press('e', { metaKey: true });
  press('e', { altKey: true });
  press('x');
  expect(keys()).toEqual([]);
  expect(typed.defaultPrevented).toBe(false);
});

it('in edit mode forwards Ctrl/Cmd+Z as undo and Ctrl/Cmd+Shift+Z as redo, preventing the default', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(press('z', { ctrlKey: true }).defaultPrevented).toBe(true);
  expect(press('Z', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
  press('z', { metaKey: true });
  press('z', { metaKey: true, shiftKey: true });
  expect(keys()).toEqual([
    { type: 'cf:key', key: 'undo' },
    { type: 'cf:key', key: 'redo' },
    { type: 'cf:key', key: 'undo' },
    { type: 'cf:key', key: 'redo' },
  ]);
});

it('undo/redo are not forwarded while navigating, while typing or with Alt', () => {
  env.hello();
  expect(press('z', { ctrlKey: true }).defaultPrevented).toBe(false);
  env.post({ type: 'cf:setMode', mode: 'edit' });
  const typed = press('z', { ctrlKey: true }, document.getElementById('i')!);
  press('z', { ctrlKey: true, altKey: true });
  expect(keys()).toEqual([]);
  expect(typed.defaultPrevented).toBe(false);
});

it('in edit mode forwards Delete, Backspace, Ctrl/Cmd+D and Alt+arrows', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(press('Delete').defaultPrevented).toBe(true);
  press('Backspace');
  press('d', { ctrlKey: true });
  press('D', { metaKey: true });
  press('ArrowUp', { altKey: true });
  expect(press('ArrowDown', { altKey: true }).defaultPrevented).toBe(true);
  expect(keys().map((k) => k.key)).toEqual(['delete', 'delete', 'duplicate', 'duplicate', 'moveUp', 'moveDown']);
});

it('structure keys are ignored while typing and in navigate mode; Alt+E stays ignored', () => {
  env.hello();
  expect(press('Delete').defaultPrevented).toBe(false);
  env.post({ type: 'cf:setMode', mode: 'edit' });
  press('Delete', {}, document.getElementById('i')!);
  press('Backspace', {}, document.getElementById('ce')!);
  press('e', { altKey: true });
  press('ArrowDown');
  expect(keys()).toEqual([]);
});

it('structure keys with Shift are not forwarded (Ctrl/Cmd+Shift+Z stays redo)', () => {
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'edit' });
  expect(press('Delete', { shiftKey: true }).defaultPrevented).toBe(false);
  press('Backspace', { shiftKey: true });
  expect(press('D', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
  press('d', { metaKey: true, shiftKey: true });
  press('ArrowUp', { altKey: true, shiftKey: true });
  expect(keys()).toEqual([]);
  press('Z', { ctrlKey: true, shiftKey: true });
  expect(keys().map((k) => k.key)).toEqual(['redo']);
});
