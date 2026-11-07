import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startRuntime } from '../src/index.js';
import { click, setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
const h1 = () => document.querySelector('h1') as HTMLElement;
const dbl = (el: Element) => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(ev);
  return ev;
};
const commits = () => env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === 'cf:textCommit');

beforeEach(() => {
  document.body.innerHTML = '<h1 data-cf="headaaaa">Hello</h1><h2 data-cf="mixedaaa">A <b>bold</b></h2><i data-cf="otheraaa">x</i>';
  env = setupParent();
  startRuntime({ token: 'tok', version: '1' });
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'navigate' });
  env.post({ type: 'cf:setMode', mode: 'edit' });
  env.parentPost.mockClear();
});
afterEach(async () => {
  await new Promise((r) => requestAnimationFrame(r)); // let queued rect frames and tree timers finish while the parent still exists
  await new Promise((r) => setTimeout(r, 200));
  env.restore();
});

describe('inline text editing', () => {
  it('dblclick turns on contenteditable', () => {
    dbl(h1());
    expect(h1().getAttribute('contenteditable')).toBe('plaintext-only');
  });

  it('typing + Enter commits the new text and ends the edit', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    const ev = key(h1(), 'Enter');
    expect(ev.defaultPrevented).toBe(true);
    expect(commits()).toEqual([{ type: 'cf:textCommit', key: 'headaaaa#0', text: 'Bye' }]);
    expect(h1().hasAttribute('contenteditable')).toBe(false);
  });

  it('Shift+Enter does not commit', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    key(h1(), 'Enter', { shiftKey: true });
    expect(commits()).toEqual([]);
    expect(h1().hasAttribute('contenteditable')).toBe(true);
  });

  it('losing focus commits', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    h1().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(commits()).toHaveLength(1);
    expect(h1().hasAttribute('contenteditable')).toBe(false);
  });

  it('does not send when the text did not change', () => {
    dbl(h1());
    key(h1(), 'Enter');
    expect(commits()).toEqual([]);
  });

  it('Esc restores the original text and sends nothing', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    key(h1(), 'Escape');
    expect(h1().textContent).toBe('Hello');
    expect(commits()).toEqual([]);
    expect(h1().hasAttribute('contenteditable')).toBe(false);
  });

  it('restores a previous contenteditable value', () => {
    h1().setAttribute('contenteditable', 'true');
    dbl(h1());
    key(h1(), 'Escape');
    expect(h1().getAttribute('contenteditable')).toBe('true');
  });

  it('an element with element children does not enter edit', () => {
    dbl(document.querySelector('h2')!);
    expect(document.querySelector('h2')!.hasAttribute('contenteditable')).toBe(false);
  });

  it('does nothing in navigate mode', () => {
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    dbl(h1());
    expect(h1().hasAttribute('contenteditable')).toBe(false);
  });

  it('switching to navigate cancels the edit without sending', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    expect(h1().textContent).toBe('Hello');
    expect(h1().hasAttribute('contenteditable')).toBe(false);
    expect(commits()).toEqual([]);
  });

  it('the picker does not intercept clicks inside the edited element', () => {
    dbl(h1());
    expect(click(h1()).defaultPrevented).toBe(false);
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    h1().dispatchEvent(md);
    expect(md.defaultPrevented).toBe(false);
  });

  it('a click outside selects normally and commits the edit', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    const ev = click(document.querySelector('i')!);
    expect(ev.defaultPrevented).toBe(true);
    expect(commits()).toHaveLength(1);
    expect(h1().hasAttribute('contenteditable')).toBe(false);
    expect(env.parentPost.mock.calls.some((c) => c[0].type === 'cf:select')).toBe(true);
  });

  it('Esc and E typed in the editor are not forwarded to the host', () => {
    dbl(h1());
    key(h1(), 'e');
    key(h1(), 'Escape');
    expect(env.parentPost.mock.calls.some((c) => c[0].type === 'cf:key')).toBe(false);
  });
});
