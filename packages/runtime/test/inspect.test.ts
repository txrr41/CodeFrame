import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, type App } from 'vue';
import { createBridge } from '../src/bridge.js';
import { createPicker } from '../src/picker.js';
import { inspect } from '../src/inspect.js';
import { setupParent } from './helpers.js';

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('inspect', () => {
  it('returns computed styles, classes and text', () => {
    const style = document.createElement('style');
    style.textContent = '.box{padding-top:12px}';
    document.head.append(style);
    document.body.innerHTML = '<p class="box data-cf-x other">hello</p>';
    const data = inspect(document.querySelector('p')!);
    expect(data.styles['padding-top']).toBe('12px');
    expect(data.classes).toEqual(['box', 'other']);
    expect(data.text).toBe('hello');
    expect(data.components).toEqual([]);
  });

  it('parent.display comes from the parent', () => {
    document.body.innerHTML = '<div style="display:flex"><p>x</p></div>';
    expect(inspect(document.querySelector('p')!).parent).toEqual({ display: 'flex' });
    expect(inspect(document.documentElement).parent).toBeNull();
  });

  it('text is null when a child is an element', () => {
    document.body.innerHTML = '<div>a<span>b</span></div>';
    expect(inspect(document.querySelector('div')!).text).toBeNull();
  });

  describe('with real Vue', () => {
    let app: App | undefined;
    afterEach(() => app?.unmount());

    it('lists component name and primitive props', () => {
      const Inner = defineComponent({
        name: 'Inner',
        props: { label: String, items: Array, count: { type: Number, required: true } },
        setup: (p) => () => h('div', { class: 'in' }, p.label),
      });
      const Page = defineComponent({
        setup: () => () => h(Inner, { 'data-cf-u-abc12345': '', label: 'Oi', items: [1], count: 2 }),
      });
      const host = document.createElement('div');
      document.body.append(host);
      app = createApp(Page);
      app.config.warnHandler = () => {};
      app.mount(host);
      const comps = inspect(host.querySelector('.in')!).components;
      expect(comps).toHaveLength(1);
      expect(comps[0]!.id).toBe('abc12345');
      expect(comps[0]!.name).toBe('Inner');
      expect(comps[0]!.props).toEqual([
        { name: 'label', type: 'string', required: false, value: 'Oi' },
        { name: 'items', type: 'array', required: false, value: null },
        { name: 'count', type: 'number', required: true, value: 2 },
      ]);
    });
  });
});

describe('cf:inspect over the bridge', () => {
  let env: ReturnType<typeof setupParent>;
  let bridge: ReturnType<typeof createBridge>;
  let picker: ReturnType<typeof createPicker>;
  beforeEach(() => {
    document.body.innerHTML = '<p data-cf="paraaaaa">hi</p>';
    env = setupParent();
    picker = createPicker(window, (bridge = createBridge(window, 'tok', {
      onInspect: (key) => {
        const el = picker.elementByKey(key);
        if (el) bridge.send({ type: 'cf:inspected', key, data: inspect(el) });
      },
    })));
  });
  afterEach(() => {
    picker.dispose();
    bridge.dispose();
    env.restore();
  });

  it('does not answer before hello', () => {
    env.post({ type: 'cf:inspect', key: 'paraaaaa#0' });
    expect(env.parentPost).not.toHaveBeenCalled();
  });

  it('answers after hello, ignores unknown keys', () => {
    env.hello();
    env.parentPost.mockClear();
    env.post({ type: 'cf:inspect', key: 'nope#0' });
    expect(env.parentPost).not.toHaveBeenCalled();
    env.post({ type: 'cf:inspect', key: 'paraaaaa#0' });
    expect(env.parentPost).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'cf:inspected', key: 'paraaaaa#0', data: expect.objectContaining({ text: 'hi' }) }),
      'vscode-webview://abc',
    );
  });
});
