import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STYLE_PROPS, type InspectData, type SourceEntry, type TreeNode } from '@codeframe/core';
import { effectScope } from 'vue';
import App from '../src/App.vue';
import { useEdit } from '../src/edit';
import { posted } from './vscode-stub';

const tree: TreeNode[] = [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [
      { key: 'aaaaaaa#0', ownId: 'aaaaaaa', useIds: [], children: [] },
      { key: 'bbbbbbb#0', ownId: 'ccccccc', useIds: ['bbbbbbb'], children: [] },
    ],
  },
];

const entry = (id: string, tag: string, line: number, kind: SourceEntry['kind'] = 'element', file = 'src/App.vue'): SourceEntry => ({
  id,
  file,
  line,
  column: 3,
  tag,
  kind,
  inFor: false,
  inIf: false,
  inSlot: false,
});
const entries: SourceEntry[] = [
  entry('root000', 'main', 2),
  entry('aaaaaaa', 'button', 5),
  entry('bbbbbbb', 'BaseCard', 9, 'component'),
  entry('ccccccc', 'div', 2, 'element', 'src/components/BaseCard.vue'),
];

function styles(over: Partial<InspectData['styles']> = {}): InspectData['styles'] {
  const s = {} as InspectData['styles'];
  for (const p of STYLE_PROPS) s[p] = '0px';
  return { ...s, display: 'block', 'font-weight': '400', ...over };
}

const data = (over: Partial<InspectData> = {}): InspectData => ({ styles: styles(), classes: ['btn'], text: 'Hi', components: [], ...over });

const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const edits = () => posted.filter((m): m is { type: 'edit'; requestId: number; op: unknown } => (m as { type: string }).type === 'edit');

describe('properties panel', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
  });

  async function mountApp() {
    const wrapper = mount(App, { attachTo: document.body });
    w = wrapper;
    ext({ type: 'setLocale', locale: 'en' });
    ext({
      type: 'state',
      items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }],
      runtime: { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173/', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok' },
    });
    ext({ type: 'map', entries });
    await flushPromises();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    const runtimePost = vi.spyOn(frame.contentWindow!, 'postMessage');
    const fromRuntime = (msg: unknown) =>
      window.dispatchEvent(new MessageEvent('message', { data: msg, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await wrapper.get('iframe').trigger('load');
    fromRuntime({ type: 'cf:ready', token: 'tok' });
    fromRuntime({ type: 'cf:tree', tree });
    await flushPromises();
    return { w: wrapper, runtimePost, fromRuntime };
  }

  /** Selects a layer in edit mode and answers the runtime's `cf:inspect`. */
  async function select(key: string, inspected: InspectData = data()) {
    const ctx = await mountApp();
    await ctx.w.get('[data-test=mode-edit]').trigger('click');
    await ctx.w.get(`[role=treeitem][data-key="${key}"]`).trigger('click');
    await flushPromises();
    ctx.fromRuntime({ type: 'cf:inspected', key, data: inspected });
    await flushPromises();
    return ctx;
  }

  it('selecting asks the runtime to inspect and the extension to describe', async () => {
    const { runtimePost } = await select('aaaaaaa#0');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:inspect', key: 'aaaaaaa#0' }, 'http://localhost:5173');
    expect(posted).toContainEqual({ type: 'describe', id: 'aaaaaaa' });
  });

  it('shows values from InspectData.styles', async () => {
    const { w } = await select('aaaaaaa#0', data({ styles: styles({ 'padding-top': '12px' }) }));
    expect((w.get('[data-test=style-padding-top]').element as HTMLInputElement).value).toBe('12px');
  });

  it('padding top 16 + Enter sends setStyle with px and state null', async () => {
    const { w } = await select('aaaaaaa#0');
    const input = w.get('[data-test=style-padding-top]');
    await input.setValue('16');
    await input.trigger('keydown', { key: 'Enter' });
    expect(edits().map((m) => m.op)).toEqual([{ kind: 'setStyle', id: 'aaaaaaa', property: 'padding-top', value: '16px', state: null }]);
  });

  it('typing sends nothing until Enter or blur', async () => {
    const { w } = await select('aaaaaaa#0');
    const input = w.get('[data-test=style-width]');
    await input.setValue('12');
    await input.setValue('120');
    expect(edits()).toEqual([]);
    await input.trigger('blur');
    expect(edits().map((m) => m.op)).toEqual([{ kind: 'setStyle', id: 'aaaaaaa', property: 'width', value: '120px', state: null }]);
  });

  it('the padding lock sends 4 ops', async () => {
    const { w } = await select('aaaaaaa#0');
    const lock = w.get('[data-test=lock-padding]');
    await lock.trigger('click');
    expect(lock.attributes('aria-pressed')).toBe('true');
    const input = w.get('[data-test=style-padding-left]');
    await input.setValue('8');
    await input.trigger('keydown', { key: 'Enter' });
    expect(edits().map((m) => m.op)).toEqual(
      (['padding-top', 'padding-right', 'padding-bottom', 'padding-left'] as const).map((property) => ({
        kind: 'setStyle',
        id: 'aaaaaaa',
        property,
        value: '8px',
        state: null,
      })),
    );
  });

  it('with Hover forced, cf:forceState is sent and style ops carry state hover', async () => {
    const { w, runtimePost } = await select('aaaaaaa#0');
    await w.get('[data-test=state-hover]').trigger('click');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:forceState', key: 'aaaaaaa#0', state: 'hover' }, 'http://localhost:5173');
    const input = w.get('[data-test=style-opacity]');
    await input.setValue('0.5');
    await input.trigger('keydown', { key: 'Enter' });
    expect(edits().map((m) => m.op)).toEqual([{ kind: 'setStyle', id: 'aaaaaaa', property: 'opacity', value: '0.5', state: 'hover' }]);
  });

  it('a boolean prop sends setProp true on the component use', async () => {
    const { w } = await select(
      'bbbbbbb#0',
      data({ components: [{ id: 'bbbbbbb', name: 'BaseCard', props: [{ name: 'outlined', type: 'boolean', required: false, value: false }] }] }),
    );
    await w.get('[data-test=prop-bbbbbbb-outlined]').setValue(true);
    expect(edits().map((m) => m.op)).toEqual([{ kind: 'setProp', id: 'bbbbbbb', name: 'outlined', value: true }]);
  });

  it('object props are read only', async () => {
    const { w } = await select(
      'bbbbbbb#0',
      data({ components: [{ id: 'bbbbbbb', name: 'BaseCard', props: [{ name: 'items', type: 'array', required: false, value: null }] }] }),
    );
    expect(w.find('input[data-test=prop-bbbbbbb-items]').exists()).toBe(false);
    expect(w.get('[data-test=prop-bbbbbbb-items]').text()).toContain('array');
  });

  it('classes: remove and add', async () => {
    const { w } = await select('aaaaaaa#0');
    await w.get('[data-test=class-remove-btn]').trigger('click');
    const add = w.get('[data-test=class-add]');
    await add.setValue('primary');
    await add.trigger('keydown', { key: 'Enter' });
    expect(edits().map((m) => m.op)).toEqual([
      { kind: 'removeClass', id: 'aaaaaaa', className: 'btn' },
      { kind: 'addClass', id: 'aaaaaaa', className: 'primary' },
    ]);
  });

  it('re-inspects after an ok editResult', async () => {
    const { w, runtimePost } = await select('aaaaaaa#0');
    const input = w.get('[data-test=style-padding-top]');
    await input.setValue('16');
    await input.trigger('keydown', { key: 'Enter' });
    runtimePost.mockClear();
    ext({ type: 'editResult', requestId: edits()[0].requestId, ok: true });
    ext({ type: 'history', state: { canUndo: true, canRedo: false, undoLabel: 'padding-top', redoLabel: null } });
    await flushPromises();
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:inspect', key: 'aaaaaaa#0' }, 'http://localhost:5173');
  });

  it('Ctrl+Z undoes and Ctrl+Shift+Z redoes, not while typing', async () => {
    const { w } = await select('aaaaaaa#0');
    ext({ type: 'history', state: { canUndo: true, canRedo: true, undoLabel: 'padding-top', redoLabel: 'width' } });
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', ctrlKey: true, shiftKey: true }));
    w.get('[data-test=style-width]').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(posted.filter((m) => ['undo', 'redo'].includes((m as { type: string }).type))).toEqual([{ type: 'undo' }, { type: 'redo' }]);
    expect(w.get('[data-test=undo]').attributes('title')).toContain('padding-top');
    await w.get('[data-test=redo]').trigger('click');
    expect(posted).toContainEqual({ type: 'redo' });
  });
});

describe('useEdit', () => {
  afterEach(() => {
    posted.length = 0;
  });

  it('matches editResult by requestId and tracks history', async () => {
    const scope = effectScope();
    const edit = scope.run(() => useEdit())!;
    const op = { kind: 'setText', id: 'aaaaaaa', text: 'x' } as const;
    const first = edit.send(op);
    const second = edit.send(op);
    const [a, b] = posted as { requestId: number }[];
    expect(a.requestId).not.toBe(b.requestId);
    ext({ type: 'editResult', requestId: b.requestId, ok: false, reason: 'dirty', detail: 'src/App.vue' });
    ext({ type: 'editResult', requestId: a.requestId, ok: true });
    ext({ type: 'history', state: { canUndo: true, canRedo: false, undoLabel: 'text', redoLabel: null } });
    await expect(first).resolves.toEqual({ ok: true });
    await expect(second).resolves.toEqual({ ok: false, reason: 'dirty', detail: 'src/App.vue' });
    expect(edit.history.value.canUndo).toBe(true);
    edit.undo();
    edit.redo();
    expect(posted.slice(2)).toEqual([{ type: 'undo' }, { type: 'redo' }]);
    scope.stop();
  });
});
