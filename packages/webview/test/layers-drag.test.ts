import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SourceEntry, TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { resetConfirmations } from '../src/confirmations';
import { t } from '../src/i18n';
import { rowDropPosition } from '../src/structure';
import { posted } from './vscode-stub';

const leaf = (key: string, ownId: string): TreeNode => ({ key, ownId, useIds: [], children: [] });
const tree: TreeNode[] = [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [leaf('h1#0', 'h1'), { key: 'pp#0', ownId: 'pp', useIds: [], children: [leaf('sp#0', 'sp')] }],
  },
];
const entry = (id: string, tag: string, line: number): SourceEntry => ({
  id, file: 'src/App.vue', line, column: 3, tag, kind: 'element', inFor: false, inIf: false, inSlot: false,
});
const entries = [entry('root000', 'main', 2), entry('h1', 'h1', 3), entry('pp', 'p', 4), entry('sp', 'span', 5)];

const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const ops = () => posted.filter((m) => (m as { type: string }).type === 'edit').map((m) => (m as { op: unknown }).op);
function ptr(el: Element | Window, type: string, clientX: number, clientY: number) {
  const e = new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  el.dispatchEvent(e);
}

describe('rowDropPosition', () => {
  it('top quarter before, bottom quarter after, middle inside when it can contain', () => {
    expect(rowDropPosition(2, 20, true)).toBe('before');
    expect(rowDropPosition(10, 20, true)).toBe('inside');
    expect(rowDropPosition(18, 20, true)).toBe('after');
  });
  it('splits the middle in halves when it cannot contain', () => {
    expect(rowDropPosition(8, 20, false)).toBe('before');
    expect(rowDropPosition(12, 20, false)).toBe('after');
  });
});

describe('layers drag', () => {
  let w: VueWrapper | undefined;
  const original = document.elementFromPoint;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
    resetConfirmations();
    document.elementFromPoint = original;
  });

  async function setup() {
    const wrapper = mount(App, { attachTo: document.body });
    w = wrapper;
    ext({ type: 'setLocale', locale: 'en' });
    ext({
      type: 'state',
      items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }],
      runtime: { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173/', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok' },
    });
    ext({ type: 'map', entries });
    ext({ type: 'palette', components: [], library: null });
    await flushPromises();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    await wrapper.get('iframe').trigger('load');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:ready', token: 'tok' }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:tree', tree }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await flushPromises();
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    return wrapper;
  }
  const row = (wrapper: VueWrapper, key: string) => wrapper.get(`[role=treeitem][data-key="${key}"]`);
  /** The pointer is over `key` at `offsetY` of a 20 px tall row. */
  function over(wrapper: VueWrapper, key: string, offsetY: number) {
    const el = row(wrapper, key).element;
    el.getBoundingClientRect = () => ({ left: 0, top: 100, right: 200, bottom: 120, width: 200, height: 20, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect;
    document.elementFromPoint = () => el;
    return 100 + offsetY;
  }

  it('moves a row to the lower part of another row', async () => {
    const wrapper = await setup();
    const src = row(wrapper, 'h1#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'pp#0', 19);
    ptr(src, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'pp#0').attributes('data-drop')).toBe('after');
    ptr(src, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'move', id: 'h1', refId: 'pp', position: 'after' }]);
    expect(wrapper.find('[data-drop]').exists()).toBe(false);
  });

  it('a row drag previews the move in the page', async () => {
    const wrapper = await setup();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    const runtimePost = vi.spyOn(frame.contentWindow!, 'postMessage');
    const src = row(wrapper, 'h1#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'pp#0', 19);
    ptr(src, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'pp#0').attributes('data-drop')).toBe('after');
    const sent = runtimePost.mock.calls.map((c) => c[0] as { type: string }).filter((m) => m.type === 'cf:preview');
    expect(sent.at(-1)).toEqual({ type: 'cf:preview', source: { kind: 'move', key: 'h1#0' }, slot: { refKey: 'pp#0', position: 'after' } });
    ptr(src, 'pointerup', 6, y);
  });

  it('marks a descendant as invalid and sends nothing', async () => {
    const wrapper = await setup();
    const src = row(wrapper, 'pp#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'sp#0', 10);
    ptr(src, 'pointermove', 6, y);
    await flushPromises();
    const target = row(wrapper, 'sp#0');
    expect(target.attributes('data-drop-invalid')).toBeDefined();
    expect(target.text()).toContain(t('drop.invalid'));
    ptr(src, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('marks another instance of the same v-for item as invalid', async () => {
    const wrapper = await setup();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    const twin: TreeNode[] = [{ ...tree[0]!, children: [leaf('h1#0', 'h1'), leaf('h1#1', 'h1'), ...tree[0]!.children.slice(1)] }];
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:tree', tree: twin }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await flushPromises();
    const src = row(wrapper, 'h1#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'h1#1', 19);
    ptr(src, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'h1#1').attributes('data-drop-invalid')).toBeDefined();
    ptr(src, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('inserts a palette item inside a row', async () => {
    const wrapper = await setup();
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
    ptr(item, 'pointerdown', 5, 5);
    ptr(item, 'pointermove', 5, 30);
    const y = over(wrapper, 'root000#0', 10);
    ptr(item, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'root000#0').attributes('data-drop')).toBe('inside');
    ptr(item, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'root000', position: 'inside', node: { type: 'element', tag: 'section', text: null } }]);
  });

  it('a plain click still selects and does not drag', async () => {
    const wrapper = await setup();
    const src = row(wrapper, 'h1#0');
    ptr(src.element, 'pointerdown', 5, 5);
    ptr(src.element, 'pointermove', 6, 6);
    ptr(src.element, 'pointerup', 6, 6);
    await src.trigger('click');
    await flushPromises();
    expect(src.attributes('aria-selected')).toBe('true');
    expect(ops()).toEqual([]);
  });

  it('Esc cancels a row drag', async () => {
    const wrapper = await setup();
    const src = row(wrapper, 'h1#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'pp#0', 19);
    ptr(src, 'pointermove', 6, y);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(wrapper.find('[data-drop]').exists()).toBe(false);
    ptr(src, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('a row that is a component root takes no drop inside: the middle goes after its use', async () => {
    const wrapper = await setup();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    const bb: TreeNode = { key: 'bbn#0', ownId: 'bbroot', useIds: ['bb'], children: [] };
    ext({ type: 'map', entries: [...entries, { ...entry('bb', 'BaseButton', 6), kind: 'component' }, { ...entry('bbroot', 'button', 2), file: 'src/components/BaseButton.vue' }] });
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:tree', tree: [{ ...tree[0]!, children: [...tree[0]!.children, bb] }] }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await flushPromises();
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
    ptr(item, 'pointerdown', 5, 5);
    ptr(item, 'pointermove', 5, 30);
    const y = over(wrapper, 'bbn#0', 11);
    ptr(item, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'bbn#0').attributes('data-drop')).toBe('after');
    ptr(item, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'bb', position: 'after', node: { type: 'element', tag: 'section', text: null } }]);
  });

  it('a lost pointer capture does not stop the drag: a pointerup on the window still ends it', async () => {
    const wrapper = await setup();
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
    ptr(item, 'pointerdown', 5, 5);
    ptr(item, 'pointermove', 5, 30);
    item.dispatchEvent(new MouseEvent('lostpointercapture', { bubbles: true }));
    await flushPromises();
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(true);
    const y = over(wrapper, 'root000#0', 10);
    ptr(window, 'pointermove', 6, y);
    ptr(window, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'root000', position: 'inside', node: { type: 'element', tag: 'section', text: null } }]);
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(false);
  });

  it('a pointercancel on the window cancels the drag', async () => {
    const wrapper = await setup();
    const src = row(wrapper, 'h1#0').element;
    ptr(src, 'pointerdown', 5, 5);
    ptr(src, 'pointermove', 5, 30);
    const y = over(wrapper, 'pp#0', 19);
    ptr(window, 'pointermove', 6, y);
    await flushPromises();
    expect(row(wrapper, 'pp#0').attributes('data-drop')).toBe('after');
    ptr(window, 'pointercancel', 6, y);
    await flushPromises();
    expect(wrapper.find('[data-drop]').exists()).toBe(false);
    ptr(window, 'pointerup', 6, y);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  describe('spring-loaded tab', () => {
    afterEach(() => vi.useRealTimers());

    it('opens the Layers tab after resting on it, then drops on a row', async () => {
      const wrapper = await setup();
      await wrapper.get('[role=tab][data-tab=components]').trigger('click');
      vi.useFakeTimers();
      const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
      const tab = wrapper.get('[role=tab][data-tab=layers]').element;
      ptr(item, 'pointerdown', 5, 5);
      ptr(item, 'pointermove', 5, 30);
      document.elementFromPoint = () => tab;
      ptr(item, 'pointermove', 6, 31);
      await flushPromises();
      expect(tab.hasAttribute('data-spring')).toBe(true);
      vi.advanceTimersByTime(400);
      await flushPromises();
      expect(tab.getAttribute('aria-selected')).toBe('true');
      expect(tab.hasAttribute('data-spring')).toBe(false);
      const y = over(wrapper, 'root000#0', 10);
      ptr(item, 'pointermove', 6, y);
      ptr(item, 'pointerup', 6, y);
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'insert', id: 'root000', position: 'inside', node: { type: 'element', tag: 'section', text: null } }]);
    });

    it('after the switch hides the palette item, a pointerup on the window over a row inserts', async () => {
      const wrapper = await setup();
      await wrapper.get('[role=tab][data-tab=components]').trigger('click');
      vi.useFakeTimers();
      const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
      const tab = wrapper.get('[role=tab][data-tab=layers]').element;
      ptr(item, 'pointerdown', 5, 5);
      ptr(item, 'pointermove', 5, 30);
      document.elementFromPoint = () => tab;
      ptr(item, 'pointermove', 6, 31);
      vi.advanceTimersByTime(400);
      await flushPromises();
      expect(tab.getAttribute('aria-selected')).toBe('true');
      // The hidden item lost the capture: the events now reach the window only.
      item.dispatchEvent(new MouseEvent('lostpointercapture', { bubbles: true }));
      const y = over(wrapper, 'root000#0', 10);
      ptr(window, 'pointermove', 6, y);
      await flushPromises();
      expect(row(wrapper, 'root000#0').attributes('data-drop')).toBe('inside');
      ptr(window, 'pointerup', 6, y);
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'insert', id: 'root000', position: 'inside', node: { type: 'element', tag: 'section', text: null } }]);
      expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(false);
    });

    it('does not switch when the pointer leaves before 400 ms', async () => {
      const wrapper = await setup();
      await wrapper.get('[role=tab][data-tab=components]').trigger('click');
      vi.useFakeTimers();
      const item = wrapper.get('[data-test=palette-item][data-item="section"]').element;
      const tab = wrapper.get('[role=tab][data-tab=layers]').element;
      ptr(item, 'pointerdown', 5, 5);
      ptr(item, 'pointermove', 5, 30);
      document.elementFromPoint = () => tab;
      ptr(item, 'pointermove', 6, 31);
      vi.advanceTimersByTime(300);
      document.elementFromPoint = () => null;
      ptr(item, 'pointermove', 60, 300);
      vi.advanceTimersByTime(500);
      await flushPromises();
      expect(tab.getAttribute('aria-selected')).toBe('false');
      expect(tab.hasAttribute('data-spring')).toBe(false);
      ptr(item, 'pointerup', 60, 300);
    });
  });
});
