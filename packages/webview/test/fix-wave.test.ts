// Final review fix wave (webview): where a canvas text edit lands, the owner prop, removable classes,
// "saved but another rule wins", and the failure texts.
import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STYLE_PROPS, type InspectData, type NodeInfo, type SourceEntry, type TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { resetConfirmations } from '../src/confirmations';
import { t } from '../src/i18n';
import { OVERRIDE_CHECK } from '../src/style-check';
import { posted } from './vscode-stub';

const leaf = (key: string, ownId: string | undefined, useIds: string[] = []): TreeNode =>
  ownId === undefined ? { key, useIds, children: [] } : { key, ownId, useIds, children: [] };

const tree: TreeNode[] = [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [
      // <BaseButton>Click</BaseButton> rendering <button class="base-button"><slot /></button>
      leaf('btnown0#0', 'btnown0', ['btnuse0']),
      // <v-btn>Aceitar</v-btn>: no template of its own
      leaf('vbtnuse#0', undefined, ['vbtnuse']),
      // PageHeader's non-root <h1>{{ title }}</h1>
      leaf('h1own00#0', 'h1own00'),
      // <p>Static</p>
      leaf('statown#0', 'statown'),
      // A root with static text in its own file: <button>Salvar</button> in SaveButton.vue
      leaf('savown0#0', 'savown0', ['savuse0']),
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
  entry('btnuse0', 'BaseButton', 8, { kind: 'component' }),
  entry('btnown0', 'button', 2, { file: 'src/components/BaseButton.vue' }),
  entry('vbtnuse', 'v-btn', 10, { kind: 'component' }),
  entry('phuse00', 'PageHeader', 9, { kind: 'component' }),
  entry('h1own00', 'h1', 4, { file: 'src/components/PageHeader.vue' }),
  entry('statown', 'p', 4),
  entry('savuse0', 'SaveButton', 12, { kind: 'component' }),
  entry('savown0', 'button', 2, { file: 'src/components/SaveButton.vue' }),
];

function styles(over: Partial<InspectData['styles']> = {}): InspectData['styles'] {
  const s = {} as InspectData['styles'];
  for (const p of STYLE_PROPS) s[p] = '0px';
  return { ...s, display: 'block', 'font-weight': '400', ...over };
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('fix wave', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
    resetConfirmations();
  });

  async function select(key: string, inspected: InspectData = data(), infos: Record<string, NodeInfo> = {}) {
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
    for (const [id, i] of Object.entries(infos)) ext({ type: 'nodeInfo', id, info: i });
    await flushPromises();
    return { w: wrapper, runtimePost, fromRuntime };
  }

  async function reply(ok: boolean, reason?: string, detail: string | null = null) {
    const last = edits().at(-1)!;
    ext(ok ? { type: 'editResult', requestId: last.requestId, ok } : { type: 'editResult', requestId: last.requestId, ok, reason, detail });
    await flushPromises();
  }

  const slotInfos = {
    btnown0: info({ tag: 'button', text: { source: 'elements', value: null, expression: null }, staticClasses: ['base-button'] }),
    btnuse0: info({ tag: 'BaseButton', isComponent: true, text: { source: 'static', value: 'Click', expression: null } }),
  };

  describe('C1: a text edit on a slot never goes to the component file', () => {
    it('describes both the element and its use site', async () => {
      await select('btnown0#0');
      expect(posted).toContainEqual({ type: 'describe', id: 'btnown0' });
      expect(posted).toContainEqual({ type: 'describe', id: 'btnuse0' });
    });

    it('<button><slot /></button>: setText goes to the use site', async () => {
      const { fromRuntime } = await select('btnown0#0', data(), slotInfos);
      fromRuntime({ type: 'cf:textCommit', key: 'btnown0#0', text: 'Salvar' });
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'setText', id: 'btnuse0', text: 'Salvar' }]);
    });

    it('with the scope bar explicitly on "component", it goes to the element (the engine then refuses a slot)', async () => {
      const { w, fromRuntime } = await select('btnown0#0', data(), slotInfos);
      await w.get('[data-test=scope-component]').trigger('click');
      fromRuntime({ type: 'cf:textCommit', key: 'btnown0#0', text: 'Salvar' });
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'setText', id: 'btnown0', text: 'Salvar' }]);
    });

    it('static text in the component file stays on the element', async () => {
      const { fromRuntime } = await select('savown0#0', data(), {
        savown0: info({ tag: 'button' }),
        savuse0: info({ tag: 'SaveButton', isComponent: true, text: { source: 'none', value: null, expression: null } }),
      });
      fromRuntime({ type: 'cf:textCommit', key: 'savown0#0', text: 'Gravar' });
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'setText', id: 'savown0', text: 'Gravar' }]);
    });

    it('the engine refusal for an element child is explained', async () => {
      const { w, fromRuntime } = await select('statown#0');
      fromRuntime({ type: 'cf:textCommit', key: 'statown#0', text: 'X' });
      await flushPromises();
      await reply(false, 'unsupported', 'elements');
      expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.elements'));
    });
  });

  describe('I2: Vuetify text', () => {
    it('<v-btn>Aceitar</v-btn> (no template of its own): setText on the use site', async () => {
      const { fromRuntime } = await select('vbtnuse#0', data(), { vbtnuse: info({ tag: 'v-btn', isComponent: true, text: { source: 'static', value: 'Aceitar', expression: null } }) });
      fromRuntime({ type: 'cf:textCommit', key: 'vbtnuse#0', text: 'Recusar' });
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'setText', id: 'vbtnuse', text: 'Recusar' }]);
    });
  });

  describe('minor 9: only text of the selected node, in edit mode', () => {
    it('a commit for another node is reverted and sends nothing', async () => {
      const { fromRuntime, runtimePost } = await select('statown#0');
      runtimePost.mockClear();
      fromRuntime({ type: 'cf:textCommit', key: 'vbtnuse#0', text: 'X' });
      await flushPromises();
      expect(ops()).toEqual([]);
      expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'vbtnuse#0' }, 'http://localhost:5173');
    });

    it('a commit outside edit mode is reverted and sends nothing', async () => {
      const { w, fromRuntime, runtimePost } = await select('statown#0');
      await w.get('[data-test=mode-navigate]').trigger('click');
      runtimePost.mockClear();
      fromRuntime({ type: 'cf:textCommit', key: 'statown#0', text: 'X' });
      await flushPromises();
      expect(ops()).toEqual([]);
      expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:textRevert', key: 'statown#0' }, 'http://localhost:5173');
    });
  });

  describe('I6: "Edit at the source" through the owner of a non-root element', () => {
    it('PageHeader <h1>{{ title }}</h1>: setProp title on the PageHeader use', async () => {
      const owner = { id: 'phuse00', name: 'PageHeader', props: [{ name: 'title', type: 'string' as const, required: true, value: 'Pedidos' }] };
      const { w, fromRuntime } = await select('h1own00#0', data({ owner }), {
        h1own00: info({ tag: 'h1', text: { source: 'interpolation', value: null, expression: 'title' } }),
      });
      expect(w.get('[data-test=notice-text]').text()).toContain(t('notice.textProp', { name: 'title' }));
      fromRuntime({ type: 'cf:textCommit', key: 'h1own00#0', text: 'Vendas' });
      await flushPromises();
      expect(ops()).toEqual([{ kind: 'setText', id: 'h1own00', text: 'Vendas' }]);
      await reply(false, 'dynamic', 'title');
      await w.get('[data-test=notice-edit-source]').trigger('click');
      await flushPromises();
      expect(ops().at(-1)).toEqual({ kind: 'setProp', id: 'phuse00', name: 'title', value: 'Vendas' });
    });
  });

  describe('I4: only classes of the target template can be removed', () => {
    it('library, dynamic and other classes are read-only with a hint', async () => {
      const { w } = await select('statown#0', data({ classes: ['title', 'mt-2', 'v-theme--light', 'is-open'] }), {
        statown: info({ tag: 'p', staticClasses: ['title', 'mt-2'], dynamicClass: true }),
      });
      expect(w.find('[data-test=class-remove-title]').exists()).toBe(true);
      expect(w.find('[data-test=class-remove-mt-2]').exists()).toBe(true);
      expect(w.find('[data-test=class-remove-v-theme--light]').exists()).toBe(false);
      expect(w.get('[data-test=class-readonly-v-theme--light]').text()).toContain(t('classes.fromLibrary'));
      expect(w.get('[data-test=class-readonly-is-open]').text()).toContain(t('classes.fromBinding'));
      await w.get('[data-test=class-remove-title]').trigger('click');
      expect(ops()).toEqual([{ kind: 'removeClass', id: 'statown', className: 'title' }]);
    });

    it("a class of the component's own template is read-only while the target is the use site", async () => {
      const { w } = await select('btnown0#0', data({ classes: ['base-button'] }), slotInfos);
      expect(w.find('[data-test=class-remove-base-button]').exists()).toBe(false);
      expect(w.get('[data-test=class-readonly-base-button]').text()).toContain(t('classes.fromComponent'));
    });

    it('nothing is removable before the target is described', async () => {
      const { w } = await select('statown#0', data({ classes: ['title'] }));
      expect(w.find('[data-test=class-remove-title]').exists()).toBe(false);
    });

    it('failure texts: a class not in the template, and an edit that changed nothing', async () => {
      const { w } = await select('statown#0', data({ classes: ['title'] }), { statown: info({ tag: 'p', staticClasses: ['title'] }) });
      await w.get('[data-test=class-remove-title]').trigger('click');
      await reply(false, 'notFound');
      expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.classNotOwned', { name: 'title' }));
      const add = w.get('[data-test=class-add]');
      await add.setValue('title');
      await add.trigger('keydown', { key: 'Enter' });
      await reply(false, 'unsupported', 'nochange');
      expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.nochange'));
    });
  });

  describe('I3: saved, but another rule wins', () => {
    async function setPadding(wrapper: VueWrapper, value: string) {
      const input = wrapper.get('[data-test=style-padding-top]');
      await input.setValue(value);
      await input.trigger('keydown', { key: 'Enter' });
      await flushPromises();
    }

    it('the computed value still differs after the edit settles: notice with "Open in code"', async () => {
      const settle = OVERRIDE_CHECK.settleMs;
      OVERRIDE_CHECK.settleMs = 10;
      try {
        const { w, fromRuntime } = await select('statown#0');
        await setPadding(w, '16');
        await reply(true);
        fromRuntime({ type: 'cf:inspected', key: 'statown#0', data: data() });
        await flushPromises();
        expect(w.find('[data-test=notice-overridden]').exists()).toBe(false);
        await sleep(30);
        await flushPromises();
        const notice = w.get('[data-test=notice-overridden]');
        expect(notice.text()).toContain(t('notice.overridden', { property: 'padding-top', actual: '0px' }));
        await notice.get('[data-test=notice-open-code]').trigger('click');
        expect(posted).toContainEqual({ type: 'openInEditor', file: 'src/App.vue', line: 4, column: 3 });
        // The HMR caught up: the value applies, the notice goes away.
        fromRuntime({ type: 'cf:inspected', key: 'statown#0', data: data({ styles: styles({ 'padding-top': '16px' }) }) });
        await flushPromises();
        expect(w.find('[data-test=notice-overridden]').exists()).toBe(false);
      } finally {
        OVERRIDE_CHECK.settleMs = settle;
      }
    });

    it('no notice when the value applies, or for values that cannot be compared', async () => {
      const settle = OVERRIDE_CHECK.settleMs;
      OVERRIDE_CHECK.settleMs = 10;
      try {
        const { w, fromRuntime } = await select('statown#0');
        await setPadding(w, '16');
        await reply(true);
        fromRuntime({ type: 'cf:inspected', key: 'statown#0', data: data({ styles: styles({ 'padding-top': '16px' }) }) });
        await sleep(30);
        await flushPromises();
        expect(w.find('[data-test=notice-overridden]').exists()).toBe(false);
        const width = w.get('[data-test=style-width]');
        await width.setValue('50%');
        await width.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        await reply(true);
        fromRuntime({ type: 'cf:inspected', key: 'statown#0', data: data() });
        await sleep(30);
        await flushPromises();
        expect(w.find('[data-test=notice-overridden]').exists()).toBe(false);
      } finally {
        OVERRIDE_CHECK.settleMs = settle;
      }
    });
  });
});
