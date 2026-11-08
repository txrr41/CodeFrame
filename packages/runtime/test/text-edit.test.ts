import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startRuntime } from '../src/index.js';
import { click, setupParent } from './helpers.js';

let env: ReturnType<typeof setupParent>;
let stop: () => void;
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
  stop = startRuntime({ token: 'tok', version: '1' });
  env.hello();
  env.post({ type: 'cf:setMode', mode: 'navigate' });
  env.post({ type: 'cf:setMode', mode: 'edit' });
  env.parentPost.mockClear();
});
afterEach(() => {
  stop();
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

  it('cancel keeps the original Text node (frameworks hold a reference to it)', () => {
    const node = h1().firstChild;
    dbl(h1());
    h1().textContent = 'Bye'; // replaces the Text node, as a browser may do while editing
    key(h1(), 'Escape');
    expect(h1().firstChild).toBe(node);
    expect(h1().textContent).toBe('Hello');
  });

  it('Enter/Esc during IME composition do nothing', () => {
    dbl(h1());
    h1().textContent = 'Bye';
    key(h1(), 'Enter', { isComposing: true });
    key(h1(), 'Escape', { isComposing: true });
    expect(commits()).toEqual([]);
    expect(h1().hasAttribute('contenteditable')).toBe(true);
  });

  it('Esc does not reach the app handlers', () => {
    let reached = false;
    document.body.addEventListener('keydown', () => (reached = true));
    dbl(h1());
    key(h1(), 'Escape');
    expect(reached).toBe(false);
  });

  it('an empty text is not committed: it restores the original', () => {
    dbl(h1());
    h1().textContent = '';
    key(h1(), 'Enter');
    expect(commits()).toEqual([]);
    expect(h1().textContent).toBe('Hello');
  });

  it('control: E and Esc are forwarded when not editing', () => {
    key(document.body, 'e');
    key(document.body, 'Escape');
    const keys = env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === 'cf:key');
    expect(keys.map((m) => m.key)).toEqual(['e', 'Escape']);
  });
});

describe('cf:textRevert', () => {
  it('puts back the text from before the commit, with the same Text node', () => {
    const node = h1().firstChild as Text;
    dbl(h1());
    node.data = 'Bye';
    key(h1(), 'Enter');
    expect(h1().textContent).toBe('Bye');
    env.post({ type: 'cf:textRevert', key: 'headaaaa#0' });
    expect(h1().textContent).toBe('Hello');
    expect(h1().firstChild).toBe(node);
  });

  it('restores replaced children too, and only once', () => {
    const node = h1().firstChild as Text;
    dbl(h1());
    h1().textContent = 'Bye';
    key(h1(), 'Enter');
    env.post({ type: 'cf:textRevert', key: 'headaaaa#0' });
    expect(h1().firstChild).toBe(node);
    expect(h1().textContent).toBe('Hello');
    node.data = 'Later';
    env.post({ type: 'cf:textRevert', key: 'headaaaa#0' });
    expect(h1().textContent).toBe('Later');
  });

  it('ignores a key with no pending commit', () => {
    env.post({ type: 'cf:textRevert', key: 'otheraaa#0' });
    expect(document.querySelector('i')!.textContent).toBe('x');
  });
});

describe('I2: text-only element with no key of its own (Vuetify v-btn content)', () => {
  beforeEach(() => {
    stop();
    env.restore();
    document.body.innerHTML =
      '<button data-cf-u-vbtnaaaa=""><span class="v-btn__overlay"></span><span class="v-btn__content">Aceitar</span></button>';
    env = setupParent();
    stop = startRuntime({ token: 'tok', version: '1' });
    env.hello();
    env.post({ type: 'cf:setMode', mode: 'edit' });
    env.parentPost.mockClear();
  });
  const content = () => document.querySelector('.v-btn__content') as HTMLElement;

  it('edits the text and commits it under the nearest keyed ancestor', () => {
    dbl(content());
    expect(content().getAttribute('contenteditable')).toBe('plaintext-only');
    content().textContent = 'Recusar';
    key(content(), 'Enter');
    expect(commits()).toEqual([{ type: 'cf:textCommit', key: 'vbtnaaaa#0', text: 'Recusar' }]);
  });

  it('a revert for that key puts the text of the inner element back', () => {
    const node = content().firstChild as Text;
    dbl(content());
    node.data = 'Recusar';
    key(content(), 'Enter');
    env.post({ type: 'cf:textRevert', key: 'vbtnaaaa#0' });
    expect(content().textContent).toBe('Aceitar');
    expect(content().firstChild).toBe(node);
  });
});
