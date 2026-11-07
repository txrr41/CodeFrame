import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startRuntime } from '../src/index.js';
import { click, setupParent } from './helpers.js';

// startRuntime installs once per window and its listeners live on; the "before hello" tests must run first.
let env: ReturnType<typeof setupParent>;
const KEY = 'paraaaaa#0';
const para = () => document.querySelector('p') as HTMLElement;
const forced = () => para().hasAttribute('data-cf-force-hover');
const force = (key: string | null = KEY, state: unknown = 'hover') => env.post({ type: 'cf:forceState', key, state });

beforeEach(() => {
  document.head.innerHTML = '<style>p{color:blue}p:hover{color:red}</style>';
  document.body.innerHTML = '<p data-cf="paraaaaa">hi</p><i data-cf="otheraaa">x</i>';
  env = setupParent();
  startRuntime({ token: 'tok', version: '1' });
});
afterEach(() => env.restore());

describe('before hello', () => {
  it('ignores cf:forceState', () => {
    force();
    expect(forced()).toBe(false);
  });
});

describe('after hello', () => {
  beforeEach(() => {
    env.hello();
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    env.post({ type: 'cf:setMode', mode: 'edit' });
  });

  it('forces the state in edit mode', () => {
    force();
    expect(forced()).toBe(true);
  });

  it('rejects an invalid state', () => {
    force(KEY, 'bogus');
    expect(forced()).toBe(false);
    expect(document.querySelector('style[data-cf-force]')).toBeNull();
  });

  it('null clears', () => {
    force();
    force(null, null);
    expect(forced()).toBe(false);
  });

  it('clears on selectByKey', () => {
    force();
    env.post({ type: 'cf:selectByKey', key: 'otheraaa#0' });
    expect(forced()).toBe(false);
  });

  it('clears on click selection', () => {
    force();
    click(document.querySelector('i')!);
    expect(forced()).toBe(false);
  });

  it('clears when switching to navigate', () => {
    force();
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    expect(forced()).toBe(false);
  });

  it('ignores cf:forceState in navigate mode', () => {
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    force();
    expect(forced()).toBe(false);
  });

  it('an unknown key clears the previous force', () => {
    force();
    force('nope#0');
    expect(forced()).toBe(false);
  });
});
