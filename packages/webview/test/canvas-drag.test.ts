import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceEntry, TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import CanvasView from '../src/components/CanvasView.vue';
import { resetConfirmations } from '../src/confirmations';
import { t } from '../src/i18n';
import { posted } from './vscode-stub';

const leaf = (key: string, ownId: string | undefined, useIds: string[] = []): TreeNode =>
  ownId === undefined ? { key, useIds, children: [] } : { key, ownId, useIds, children: [] };
const tree: TreeNode[] = [
  { key: 'root000#0', ownId: 'root000', useIds: [], children: [leaf('pp#0', 'pp'), { ...leaf('bbn#0', 'bbroot', ['bb']), children: [leaf('bbin#0', 'bbin')] }, leaf('lili#0', 'lili')] },
];
const entry = (id: string, tag: string, line: number, over: Partial<SourceEntry> = {}): SourceEntry => ({
  id, file: 'src/App.vue', line, column: 3, tag, kind: 'element', inFor: false, inIf: false, inSlot: false, ...over,
});
const entries = [
  entry('root000', 'main', 2),
  entry('pp', 'p', 3),
  entry('bb', 'BaseButton', 4, { kind: 'component' }),
  entry('bbroot', 'button', 2, { file: 'src/components/BaseButton.vue' }),
  entry('bbin', 'span', 3, { file: 'src/components/BaseButton.vue' }),
  entry('lili', 'li', 5),
];
const line = { x: 10, y: 20, width: 100, height: 2 };
const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const ops = () => posted.filter((m) => (m as { type: string }).type === 'edit').map((m) => (m as { op: unknown }).op);
/** jsdom has no PointerEvent: a mouse event with the pointer id. */
function ptr(el: Element, type: string, clientX: number, clientY: number) {
  const e = new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  el.dispatchEvent(e);
}
const rect = { left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0, toJSON: () => ({}) };

describe('canvas drag', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
    resetConfirmations();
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
    frame.getBoundingClientRect = () => rect as DOMRect;
    const runtimePost = vi.spyOn(frame.contentWindow!, 'postMessage');
    const fromRuntime = (msg: unknown) =>
      window.dispatchEvent(new MessageEvent('message', { data: msg, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await wrapper.get('iframe').trigger('load');
    fromRuntime({ type: 'cf:ready', token: 'tok' });
    fromRuntime({ type: 'cf:tree', tree });
    await flushPromises();
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    return { w: wrapper, runtimePost, fromRuntime };
  }

  it('shows a valid indicator for a slot in the same file and moves on drop', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot: { refKey: 'lili#0', position: 'after', line } });
    await flushPromises();
    expect(wrapper.get('[data-test=drop-indicator]').attributes('data-valid')).toBe('true');
    fromRuntime({ type: 'cf:drop', key: 'pp#0', slot: { refKey: 'lili#0', position: 'after', line } });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'move', id: 'pp', refId: 'lili', position: 'after' }]);
    expect(wrapper.find('[data-test=drop-indicator]').exists()).toBe(false);
  });

  it('shows an invalid indicator with a label when the slot is in another file, and drops nothing', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    const slot = { refKey: 'bbin#0', position: 'before', line };
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot });
    await flushPromises();
    const ind = wrapper.get('[data-test=drop-indicator]');
    expect(ind.attributes('data-valid')).toBe('false');
    expect(ind.text()).toContain(t('drop.invalid'));
    fromRuntime({ type: 'cf:drop', key: 'pp#0', slot });
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('a drop inside a component root lands after its use, like the click path', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    const box = { x: 10, y: 20, width: 100, height: 40 };
    const slot = { refKey: 'bbn#0', position: 'inside', line: box };
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot });
    await flushPromises();
    const ind = wrapper.get('[data-test=drop-indicator]');
    expect(ind.attributes('data-valid')).toBe('true');
    expect(ind.classes()).not.toContain('is-inside');
    fromRuntime({ type: 'cf:drop', key: 'pp#0', slot });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'move', id: 'pp', refId: 'bb', position: 'after' }]);
  });

  it('ignores malformed slots from the runtime', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot: { refKey: 'lili#0', position: 'sideways', line } });
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot: { refKey: 'lili#0', position: 'after', line: { x: NaN, y: 0, width: 1, height: 1 } } });
    await flushPromises();
    expect(wrapper.find('[data-test=drop-indicator]').exists()).toBe(false);
  });

  it('drags a palette item: probes with the app coordinates, draws the slot and inserts on pointerup', async () => {
    const { w: wrapper, runtimePost, fromRuntime } = await setup();
    await wrapper.get('[role=tab][data-tab=layers]').trigger('click');
    await wrapper.get('[role=treeitem][data-key="pp#0"]').trigger('click');
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    const item = wrapper.get('[data-item="p"]');
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 7, 7);
    expect(runtimePost).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'cf:dropProbe' }), expect.anything());
    ptr(item.element, 'pointermove', 300, 200);
    const probes = runtimePost.mock.calls.map((c) => c[0] as { type: string; probe: number; x: number; y: number }).filter((m) => m.type === 'cf:dropProbe');
    expect(probes).toHaveLength(1);
    expect(probes[0]).toMatchObject({ x: 300, y: 200, dragKey: null });
    await flushPromises();
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(true);
    fromRuntime({ type: 'cf:dropSlot', probe: probes[0]!.probe, slot: { refKey: 'lili#0', position: 'before', line } });
    await flushPromises();
    expect(wrapper.get('[data-test=drop-indicator]').attributes('data-valid')).toBe('true');
    ptr(item.element, 'pointerup', 300, 200);
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'lili', position: 'before', node: { type: 'element', tag: 'p', text: 'Text' } }]);
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(false);
  });

  it('cancels a palette drag with Escape', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    await wrapper.get('[role=tab][data-tab=layers]').trigger('click');
    await wrapper.get('[role=treeitem][data-key="pp#0"]').trigger('click');
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    const item = wrapper.get('[data-item="p"]');
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 300, 200);
    fromRuntime({ type: 'cf:dropSlot', probe: 1, slot: { refKey: 'lili#0', position: 'before', line } });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    ptr(item.element, 'pointerup', 300, 200);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  async function selectP(wrapper: VueWrapper) {
    await wrapper.get('[role=tab][data-tab=layers]').trigger('click');
    await wrapper.get('[role=treeitem][data-key="pp#0"]').trigger('click');
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    return wrapper.get('[data-item="p"]');
  }
  const probesOf = (post: { mock: { calls: unknown[][] } }) => post.mock.calls.map((c) => c[0] as { type: string; probe: number }).filter((m) => m.type === 'cf:dropProbe');

  it('ignores a late probe answer after the pointer left the canvas and does not insert outside', async () => {
    const { w: wrapper, runtimePost, fromRuntime } = await setup();
    const item = await selectP(wrapper);
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 300, 200);
    const [probe] = probesOf(runtimePost);
    ptr(item.element, 'pointermove', 1500, 200);
    fromRuntime({ type: 'cf:dropSlot', probe: probe!.probe, slot: { refKey: 'lili#0', position: 'before', line } });
    await flushPromises();
    expect(wrapper.find('[data-test=drop-indicator]').exists()).toBe(false);
    ptr(item.element, 'pointerup', 1500, 200);
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('does not start a palette drag in navigate mode, and E cancels one in edit mode', async () => {
    const { w: wrapper, runtimePost } = await setup();
    const item = await selectP(wrapper);
    await wrapper.get('[data-test=mode-navigate]').trigger('click');
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 300, 200);
    ptr(item.element, 'pointerup', 300, 200);
    await flushPromises();
    expect(probesOf(runtimePost)).toHaveLength(0);
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(false);
    expect(ops()).toEqual([]);
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 300, 200);
    await flushPromises();
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    await flushPromises();
    expect(wrapper.find('[data-test=drag-ghost]').exists()).toBe(false);
  });

  it('drops the indicator when the page reloads mid move', async () => {
    const { w: wrapper, fromRuntime } = await setup();
    fromRuntime({ type: 'cf:dragOver', key: 'pp#0', slot: { refKey: 'lili#0', position: 'after', line } });
    await flushPromises();
    expect(wrapper.find('[data-test=drop-indicator]').exists()).toBe(true);
    await wrapper.get('iframe').trigger('load');
    expect(wrapper.find('[data-test=drop-indicator]').exists()).toBe(false);
  });

  it('inserts by click after a cancelled drag', async () => {
    const { w: wrapper } = await setup();
    const item = await selectP(wrapper);
    ptr(item.element, 'pointerdown', 5, 5);
    ptr(item.element, 'pointermove', 300, 200);
    ptr(item.element, 'pointercancel', 300, 200);
    await item.trigger('click');
    await flushPromises();
    expect(ops()).toHaveLength(1);
  });
});

describe('CanvasView probes', () => {
  let observe: ResizeObserverCallback | undefined;
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          observe = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('divides the pointer by the scale, and only the latest probe answers', async () => {
    const wrapper = mount(CanvasView, {
      attachTo: document.body,
      props: { appUrl: 'http://localhost:5173/', token: 'tok', mode: 'edit', selectedKey: null, label: '', dropIndicator: null },
    });
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    frame.getBoundingClientRect = () => ({ ...rect, left: 10, top: 20 }) as DOMRect;
    observe!([{ contentRect: { width: 720, height: 400 } } as ResizeObserverEntry], {} as ResizeObserver);
    await flushPromises();
    const post = vi.spyOn(frame.contentWindow!, 'postMessage');
    const from = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await wrapper.get('iframe').trigger('load');
    from({ type: 'cf:ready', token: 'tok' });
    const vm = wrapper.vm as unknown as { probe(x: number, y: number, k: string | null): void; containsPoint(x: number, y: number): boolean };
    expect(vm.containsPoint(100, 100)).toBe(true);
    expect(vm.containsPoint(5, 100)).toBe(false);
    vm.probe(110, 70, 'k');
    vm.probe(210, 120, 'k');
    const sent = post.mock.calls.map((c) => c[0] as { type: string; probe: number; x: number; y: number }).filter((m) => m.type === 'cf:dropProbe');
    expect(sent[0]).toMatchObject({ x: 200, y: 100, dragKey: 'k' });
    expect(sent[1]).toMatchObject({ x: 400, y: 200 });
    const slot = { refKey: 'a#0', position: 'after', line };
    from({ type: 'cf:dropSlot', probe: sent[0]!.probe, slot });
    expect(wrapper.emitted('dropSlot')).toBeUndefined();
    from({ type: 'cf:dropSlot', probe: sent[1]!.probe, slot });
    expect(wrapper.emitted('dropSlot')).toEqual([[slot]]);
    wrapper.unmount();
  });
});
