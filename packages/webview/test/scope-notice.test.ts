import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STYLE_PROPS, type InspectData, type NodeInfo, type SourceEntry, type TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { resetConfirmations } from '../src/confirmations';
import { t } from '../src/i18n';
import { posted } from './vscode-stub';

const leaf = (key: string, ownId: string | undefined, useIds: string[] = []): TreeNode =>
  ownId === undefined ? { key, useIds, children: [] } : { key, ownId, useIds, children: [] };

const tree: TreeNode[] = [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [
      leaf('aaaaaaa#0', 'aaaaaaa'),
      leaf('bbbbbbb#0', 'ccccccc', ['bbbbbbb']),
      leaf('fffffff#0', 'fffffff'),
      leaf('iiiiiii#0', 'iiiiiii'),
      leaf('vvvvvvv#0', undefined, ['vvvvvvv']),
      leaf('ddddddd#0', 'ddddddd'),
      leaf('ggggggg#0', 'ggggggg'),
      leaf('innerxx#0', 'innerxx'),
    ],
  },
];

const entry = (id: string, tag: string, line: number, over: Partial<SourceEntry> = {}): SourceEntry => ({
  id,
  file: 'src/App.vue',
  line,
  column: 3,
  tag,
  kind: 'element',
  inFor: false,
  inIf: false,
  inSlot: false,
  ...over,
});

const entries: SourceEntry[] = [
  entry('root000', 'main', 2),
  entry('aaaaaaa', 'button', 5),
  entry('bbbbbbb', 'BaseCard', 9, { kind: 'component' }),
  // Six more uses of BaseCard elsewhere: the component has 7 uses.
  ...[1, 2, 3, 4, 5, 6].map((n) => entry(`use000${n}`, 'BaseCard', 3, { kind: 'component', file: `src/pages/P${n}.vue` })),
  entry('ccccccc', 'div', 2, { file: 'src/components/BaseCard.vue' }),
  entry('fffffff', 'li', 12, { inFor: true }),
  entry('iiiiiii', 'p', 14, { inIf: true }),
  entry('vvvvvvv', 'v-btn', 16, { kind: 'component' }),
  entry('ddddddd', 'span', 18),
  // A second v-for item: the warning is answered once per element per session.
  entry('ggggggg', 'li', 20, { inFor: true }),
  // An element inside Chip.vue, a component used 3 times.
  entry('innerxx', 'span', 4, { file: 'src/components/Chip.vue' }),
  ...[1, 2, 3].map((n) => entry(`chip00${n}`, 'Chip', 30 + n, { kind: 'component' })),
];

function styles(): InspectData['styles'] {
  const s = {} as InspectData['styles'];
  for (const p of STYLE_PROPS) s[p] = '0px';
  return { ...s, display: 'block', 'font-weight': '400' };
}

const data = (over: Partial<InspectData> = {}): InspectData => ({ styles: styles(), classes: [], text: 'Hi', components: [], owner: null, parent: null, ...over });

const info = (over: Partial<NodeInfo> = {}): NodeInfo => ({
  tag: 'div',
  isComponent: false,
  text: { source: 'static', value: 'Hi', expression: null },
  attrs: [],
  staticClasses: [],
  dynamicClass: false,
  dynamicStyle: false,
  inFor: false,
  inIf: false,
  inSlot: false,
  ...over,
});

const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const edits = () => posted.filter((m): m is { type: 'edit'; requestId: number; op: unknown } => (m as { type: string }).type === 'edit');
const ops = () => edits().map((m) => m.op);

const cardData = data({
  components: [
    // An inner component first: the prop must come from the component this node is the use of.
    { id: 'nested1', name: 'Inner', props: [{ name: 'title', type: 'string', required: false, value: 'X' }] },
    { id: 'bbbbbbb', name: 'BaseCard', props: [{ name: 'title', type: 'string', required: false, value: 'Old' }] },
  ],
});

describe('scope and notices', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
    resetConfirmations();
  });

  async function select(key: string, inspected: InspectData = data()) {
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
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    await wrapper.get(`[role=treeitem][data-key="${key}"]`).trigger('click');
    await flushPromises();
    fromRuntime({ type: 'cf:inspected', key, data: inspected });
    await flushPromises();
    return { w: wrapper, runtimePost, fromRuntime };
  }

  async function setWidth(wrapper: VueWrapper, value: string) {
    const input = wrapper.get('[data-test=style-width]');
    await input.setValue(value);
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
  }

  async function reply(ok: true): Promise<void>;
  async function reply(ok: false, reason: string, detail?: string | null): Promise<void>;
  async function reply(ok: boolean, reason?: string, detail: string | null = null) {
    const last = edits().at(-1)!;
    ext(ok ? { type: 'editResult', requestId: last.requestId, ok } : { type: 'editResult', requestId: last.requestId, ok, reason, detail });
    await flushPromises();
  }

  it('warns before editing a v-for item', async () => {
    const { w } = await select('fffffff#0');
    expect(w.find('[data-test=notice-pending]').exists()).toBe(false);
    // The polite live region exists before any message appears.
    expect(w.get('[data-test=notices-live]').attributes('aria-live')).toBe('polite');
    await setWidth(w, '10');
    expect(ops()).toEqual([]);
    const notice = w.get('[data-test=notice-pending]');
    expect(notice.text()).toContain(t('notice.for'));
    expect(notice.attributes('role')).toBe('status');
    expect(w.get('[data-test=notices-live]').find('[data-test=notice-pending]').exists()).toBe(true);
    expect(document.activeElement).toBe(w.get('[data-test=notice-pending-confirm]').element);
    await w.get('[data-test=notice-pending-confirm]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setStyle', id: 'fffffff', property: 'width', value: '10px', state: null }]);
    expect(w.find('[data-test=notice-pending]').exists()).toBe(false);
    // Only the first edit of the element asks.
    await setWidth(w, '20');
    expect(ops()).toHaveLength(2);
  });

  it('cancelling the v-for warning sends nothing', async () => {
    const { w } = await select('ggggggg#0');
    await setWidth(w, '10');
    await w.get('[data-test=notice-pending-cancel]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([]);
    expect(w.find('[data-test=notice-pending]').exists()).toBe(false);
  });

  it('cf:textCommit sends setText on the ownId', async () => {
    const { fromRuntime } = await select('aaaaaaa#0');
    fromRuntime({ type: 'cf:textCommit', key: 'aaaaaaa#0', text: 'Buy' });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setText', id: 'aaaaaaa', text: 'Buy' }]);
  });

  it('a text from a prop: the dynamic failure offers "Edit at the source", which sends setProp on the use', async () => {
    const { w, fromRuntime, runtimePost } = await select('bbbbbbb#0', cardData);
    ext({ type: 'nodeInfo', id: 'ccccccc', info: info({ text: { source: 'interpolation', value: null, expression: 'title' } }) });
    await flushPromises();
    expect(w.get('[data-test=notice-text]').text()).toContain(t('notice.textProp', { name: 'title' }));
    fromRuntime({ type: 'cf:textCommit', key: 'bbbbbbb#0', text: 'New title' });
    await flushPromises();
    // The text lives in BaseCard.vue, used 7 times: it asks first.
    await w.get('[data-test=notice-pending-confirm]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setText', id: 'ccccccc', text: 'New title' }]);
    runtimePost.mockClear();
    await reply(false, 'dynamic', 'title');
    // The text typed in the canvas was not written: the app shows the old one again.
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'bbbbbbb#0' }, 'http://localhost:5173');
    await w.get('[data-test=notice-edit-source]').trigger('click');
    await flushPromises();
    expect(ops().at(-1)).toEqual({ kind: 'setProp', id: 'bbbbbbb', name: 'title', value: 'New title' });
  });

  it('a text from another expression points to the code', async () => {
    const { w } = await select('ddddddd#0');
    ext({ type: 'nodeInfo', id: 'ddddddd', info: info({ text: { source: 'interpolation', value: null, expression: 'user.name' } }) });
    await flushPromises();
    expect(w.get('[data-test=notice-text]').text()).toContain(t('notice.textExpr', { expression: 'user.name' }));
    expect(w.find('[data-test=notice-edit-source]').exists()).toBe(false);
    await w.get('[data-test=notice-text] [data-test=notice-open-code]').trigger('click');
    expect(posted).toContainEqual({ type: 'openInEditor', file: 'src/App.vue', line: 18, column: 3 });
  });

  it('inIf, dynamic classes and a Vuetify component explain themselves', async () => {
    let ctx = await select('iiiiiii#0');
    expect(ctx.w.get('[data-test=notice-if]').text()).toContain(t('notice.if'));
    expect(ctx.w.find('[data-test=notice-if] [data-test=notice-open-code]').exists()).toBe(true);
    ctx.w.unmount();
    posted.length = 0;

    ctx = await select('ddddddd#0');
    ext({ type: 'nodeInfo', id: 'ddddddd', info: info({ dynamicClass: true }) });
    await flushPromises();
    expect(ctx.w.get('[data-test=notice-dynamic]').text()).toContain(t('notice.dynamicClass'));
    ctx.w.unmount();
    posted.length = 0;

    ctx = await select('vvvvvvv#0');
    expect(ctx.w.get('[data-test=notice-library]').text()).toContain(t('notice.vuetify'));
  });

  it('a text commit on a 7-use component root asks first; cancelling reverts the text in the app', async () => {
    const { w, fromRuntime, runtimePost } = await select('bbbbbbb#0', cardData);
    fromRuntime({ type: 'cf:textCommit', key: 'bbbbbbb#0', text: 'All' });
    await flushPromises();
    expect(ops()).toEqual([]);
    expect(w.get('[data-test=notice-pending]').text()).toContain(t('scope.confirm', { name: 'BaseCard', count: 7 }));
    expect(w.get('[data-test=notice-pending]').text()).not.toContain(t('notice.for'));
    await w.get('[data-test=notice-pending-cancel]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([]);
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'bbbbbbb#0' }, 'http://localhost:5173');
  });

  it('a style edit on an element inside a 3-use component asks first, then not again', async () => {
    const { w } = await select('innerxx#0');
    expect(w.get('[data-test=scope]').text()).toContain(t('scope.component', { name: 'Chip', count: 3 }));
    await setWidth(w, '10');
    expect(ops()).toEqual([]);
    expect(w.get('[data-test=notice-pending]').text()).toContain(t('scope.confirm', { name: 'Chip', count: 3 }));
    await w.get('[data-test=notice-pending-confirm]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setStyle', id: 'innerxx', property: 'width', value: '10px', state: null }]);
    await reply(true);
    await setWidth(w, '20');
    expect(ops()).toHaveLength(2);
    expect(w.find('[data-test=notice-pending]').exists()).toBe(false);
  });

  // Final review I2: a library component has no template of its own; its text is the content at the use site.
  it('a text commit on a library component is written at its use site; a refusal reverts the text', async () => {
    const { w, fromRuntime, runtimePost } = await select('vvvvvvv#0');
    fromRuntime({ type: 'cf:textCommit', key: 'vvvvvvv#0', text: 'Go' });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setText', id: 'vvvvvvv', text: 'Go' }]);
    expect(w.get('[data-test=notice-library]').text()).toContain(t('notice.vuetify'));
    runtimePost.mockClear();
    await reply(false, 'unsupported');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'vvvvvvv#0' }, 'http://localhost:5173');
    expect(w.find('[data-test=notice-failure]').exists()).toBe(true);
  });

  it('a failed setText reverts the text in the app', async () => {
    const { fromRuntime, runtimePost } = await select('aaaaaaa#0');
    fromRuntime({ type: 'cf:textCommit', key: 'aaaaaaa#0', text: 'Buy' });
    await flushPromises();
    runtimePost.mockClear();
    await reply(false, 'dirty');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'aaaaaaa#0' }, 'http://localhost:5173');
  });

  it('the scope choice goes back to the default when the chosen target goes away', async () => {
    const { w } = await select('bbbbbbb#0', cardData);
    await w.get('[data-test=scope-component]').trigger('click');
    expect(document.activeElement).toBe(w.get('[data-test=scope-confirm]').element);
    expect(w.get('[data-test=scope-confirm-box]').attributes('role')).toBe('status');
    await w.get('[data-test=scope-confirm]').trigger('click');
    ext({ type: 'map', entries: entries.filter((e) => e.id !== 'ccccccc') });
    await flushPromises();
    ext({ type: 'map', entries });
    await flushPromises();
    expect(w.get('[data-test=scope-instance]').attributes('aria-pressed')).toBe('true');
    await setWidth(w, '10');
    expect(ops().at(-1)).toEqual(expect.objectContaining({ id: 'bbbbbbb' }));
  });

  it('switching to "Component · 7 uses" asks first, once per session', async () => {
    const { w } = await select('bbbbbbb#0', cardData);
    const scope = w.get('[data-test=scope]');
    expect(scope.get('[data-test=scope-instance]').attributes('aria-pressed')).toBe('true');
    expect(scope.text()).toContain(t('scope.instance'));
    expect(scope.text()).toContain(t('scope.component', { name: 'BaseCard', count: 7 }));

    await w.get('[data-test=scope-component]').trigger('click');
    expect(w.get('[data-test=scope-confirm-box]').text()).toContain(t('scope.confirm', { name: 'BaseCard', count: 7 }));
    // Not switched until confirmed.
    await setWidth(w, '10');
    expect(ops().at(-1)).toEqual(expect.objectContaining({ id: 'bbbbbbb' }));

    await w.get('[data-test=scope-confirm]').trigger('click');
    expect(w.get('[data-test=scope-component]').attributes('aria-pressed')).toBe('true');
    await setWidth(w, '20');
    expect(ops().at(-1)).toEqual({ kind: 'setStyle', id: 'ccccccc', property: 'width', value: '20px', state: null });

    await w.get('[data-test=scope-instance]').trigger('click');
    await w.get('[data-test=scope-component]').trigger('click');
    expect(w.find('[data-test=scope-confirm-box]').exists()).toBe(false);
    expect(w.get('[data-test=scope-component]').attributes('aria-pressed')).toBe('true');
  });

  it('dirty names the file; stale asks to select again; writeFailed offers the code', async () => {
    const { w } = await select('aaaaaaa#0');
    await setWidth(w, '10');
    await reply(false, 'dirty');
    expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.dirty', { file: 'src/App.vue' }));
    await setWidth(w, '11');
    await reply(false, 'stale');
    expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.stale'));
    await setWidth(w, '12');
    await reply(false, 'writeFailed');
    expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.writeFailed'));
    await w.get('[data-test=notice-failure] [data-test=notice-open-code]').trigger('click');
    expect(posted).toContainEqual({ type: 'openInEditor', file: 'src/App.vue', line: 5, column: 3 });
    await setWidth(w, '13');
    await reply(true);
    expect(w.find('[data-test=notice-failure]').exists()).toBe(false);
  });

  it('Ctrl+Z still undoes while the code peek is open', async () => {
    const { w } = await select('aaaaaaa#0');
    ext({ type: 'history', state: { canUndo: true, canRedo: true, undoLabel: 'a', redoLabel: 'b' } });
    await w.get('[data-test=view-code]').trigger('click');
    ext({ type: 'snippet', id: 'aaaaaaa', file: 'src/App.vue', line: 5, startLine: 1, text: 'a\nb' });
    await flushPromises();
    expect(w.find('[role=dialog]').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', ctrlKey: true, shiftKey: true }));
    expect(posted.filter((m) => ['undo', 'redo'].includes((m as { type: string }).type))).toEqual([{ type: 'undo' }, { type: 'redo' }]);
  });
});
