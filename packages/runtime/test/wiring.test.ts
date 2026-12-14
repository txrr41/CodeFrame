import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRuntime } from '../src/index.js';
import { click, setupParent } from './helpers.js';

// each test starts and stops its own runtime.
let env: ReturnType<typeof setupParent>;
let stop: () => void;
const KEY = 'paraaaaa#0';
const para = () => document.querySelector('p') as HTMLElement;
const forced = () => para().hasAttribute('data-cf-force-hover');
const force = (key: string | null = KEY, state: unknown = 'hover') => env.post({ type: 'cf:forceState', key, state });

beforeEach(() => {
  document.head.innerHTML = '<style>p{color:blue}p:hover{color:red}</style>';
  document.body.innerHTML = '<p data-cf="paraaaaa">hi</p><i data-cf="otheraaa">x</i>';
  env = setupParent();
  stop = startRuntime({ token: 'tok', version: '1' });
});
afterEach(() => {
  stop();
  env.restore();
});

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

describe('live drag preview', () => {
  const previewNode = () => document.querySelector('[data-cf-preview="node"]');
  const show = () => env.post({ type: 'cf:preview', source: { kind: 'move', key: 'otheraaa#0' }, slot: { refKey: KEY, position: 'before' } });
  const trees = () => env.parentPost.mock.calls.filter((c) => c[0].type === 'cf:tree').length;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  beforeEach(() => {
    env.hello();
    env.post({ type: 'cf:setMode', mode: 'edit' });
  });

  it('shows the preview without rebuilding the tree', async () => {
    await wait(200);
    const before = trees();
    show();
    expect(previewNode()).not.toBeNull();
    expect(document.querySelector('i[data-cf]')!.hasAttribute('data-cf-hidden')).toBe(true);
    await wait(200);
    expect(trees()).toBe(before);
  });

  it('switching to navigate removes it', () => {
    show();
    env.post({ type: 'cf:setMode', mode: 'navigate' });
    expect(previewNode()).toBeNull();
    expect(document.querySelector('[data-cf-hidden]')).toBeNull();
  });

  it('a kept preview goes when the page really changes', async () => {
    show();
    env.post({ type: 'cf:previewEnd', keep: true });
    await wait(0);
    expect(previewNode()).not.toBeNull();
    document.body.insertAdjacentHTML('beforeend', '<b data-cf="newbbbbb">n</b>');
    await wait(0);
    expect(previewNode()).toBeNull();
  });

  it('a drop probe over the preview answers the previous slot', () => {
    (document as unknown as { elementsFromPoint: unknown }).elementsFromPoint = () => [document.querySelector('p')!];
    const p = document.querySelector('p') as HTMLElement;
    p.getBoundingClientRect = () => ({ x: 0, y: 100, width: 100, height: 20, left: 0, top: 100, right: 100, bottom: 120 }) as DOMRect;
    env.post({ type: 'cf:dropProbe', probe: 1, x: 50, y: 102, dragKey: null });
    const slots = () => env.parentPost.mock.calls.map((c) => c[0]).filter((m) => m.type === 'cf:dropSlot');
    const first = slots().at(-1).slot;
    expect(first).toMatchObject({ refKey: KEY, position: 'before' });
    show();
    (previewNode() as HTMLElement).getBoundingClientRect = () => ({ x: 0, y: 100, width: 100, height: 20, left: 0, top: 100, right: 100, bottom: 120 }) as DOMRect;
    p.getBoundingClientRect = () => ({ x: 0, y: 120, width: 100, height: 20, left: 0, top: 120, right: 100, bottom: 140 }) as DOMRect;
    env.post({ type: 'cf:dropProbe', probe: 2, x: 50, y: 118, dragKey: null });
    expect(slots().at(-1)).toEqual({ type: 'cf:dropSlot', probe: 2, slot: first });
    // A preview at another slot (a layers row drag) does not make the old answer come back.
    env.post({ type: 'cf:preview', source: { kind: 'move', key: 'otheraaa#0' }, slot: { refKey: KEY, position: 'after' } });
    (previewNode() as HTMLElement).getBoundingClientRect = () => ({ x: 0, y: 100, width: 100, height: 20, left: 0, top: 100, right: 100, bottom: 120 }) as DOMRect;
    p.getBoundingClientRect = () => ({ x: 0, y: 80, width: 100, height: 20, left: 0, top: 80, right: 100, bottom: 100 }) as DOMRect;
    env.post({ type: 'cf:dropProbe', probe: 3, x: 50, y: 110, dragKey: null });
    expect(slots().at(-1).slot).toMatchObject({ refKey: KEY, position: 'after' });
    delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
    vi.restoreAllMocks();
  });
});
