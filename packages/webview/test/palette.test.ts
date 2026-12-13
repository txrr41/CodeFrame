import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import type { SourceEntry, TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { resetConfirmations } from '../src/confirmations';
import { t } from '../src/i18n';
import { HTML_ITEMS, VUETIFY_ITEMS } from '../src/palette';
import { posted } from './vscode-stub';

const tree: TreeNode[] = [
  { key: 'root000#0', ownId: 'root000', useIds: [], children: [{ key: 'sec#0', ownId: 'sec', useIds: [], children: [] }] },
];
const entry = (id: string, tag: string, line: number): SourceEntry => ({
  id, file: 'src/App.vue', line, column: 3, tag, kind: 'element', inFor: false, inIf: false, inSlot: false,
});
const entries = [entry('root000', 'main', 2), entry('sec', 'section', 3)];

const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const ops = () => posted.filter((m) => (m as { type: string }).type === 'edit').map((m) => (m as { op: unknown }).op);

describe('palette', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    w = undefined;
    posted.length = 0;
    resetConfirmations();
  });

  async function setup(library: 'vuetify' | null = null) {
    const wrapper = mount(App, { attachTo: document.body });
    w = wrapper;
    ext({ type: 'setLocale', locale: 'en' });
    ext({
      type: 'state',
      items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }],
      runtime: { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173/', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok' },
    });
    ext({ type: 'map', entries });
    ext({ type: 'palette', components: [{ name: 'BaseButton', file: 'src/components/BaseButton.vue' }], library });
    await flushPromises();
    const frame = wrapper.get('iframe').element as HTMLIFrameElement;
    await wrapper.get('iframe').trigger('load');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:ready', token: 'tok' }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:tree', tree }, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await flushPromises();
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    return wrapper;
  }
  const item = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-test=palette-item][data-item="${id}"]`);

  it('lists the html items with their default texts', () => {
    expect(HTML_ITEMS.map((i) => i.tag)).toEqual(['div', 'section', 'h2', 'p', 'span', 'a', 'button']);
    expect(HTML_ITEMS.find((i) => i.tag === 'div')!.textKey).toBeNull();
    expect(VUETIFY_ITEMS).toContain('v-btn');
  });

  it('disables the items without a selection and shows the hint', async () => {
    const wrapper = await setup();
    expect(item(wrapper, 'p').attributes('aria-disabled')).toBe('true');
    expect(wrapper.text()).toContain(t('palette.hint'));
    await item(wrapper, 'p').trigger('click');
    expect(ops()).toEqual([]);
  });

  it('inserts inside the selected section on click', async () => {
    const wrapper = await setup();
    await wrapper.get('[role=tab][data-tab=layers]').trigger('click');
    await wrapper.get('[role=treeitem][data-key="sec#0"]').trigger('click');
    await wrapper.get('[role=tab][data-tab=components]').trigger('click');
    await item(wrapper, 'p').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'sec', position: 'inside', node: { type: 'element', tag: 'p', text: 'Text' } }]);
  });

  it('lists the project components and only shows vuetify with the library', async () => {
    const wrapper = await setup();
    expect(wrapper.text()).toContain('BaseButton');
    expect(wrapper.find('[data-item="v-btn"]').exists()).toBe(false);
    wrapper.unmount();
    w = undefined;
    const withLib = await setup('vuetify');
    await withLib.get('[role=tab][data-tab=layers]').trigger('click');
    await withLib.get('[role=treeitem][data-key="sec#0"]').trigger('click');
    await withLib.get('[role=tab][data-tab=components]').trigger('click');
    await item(withLib, 'v-btn').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'insert', id: 'sec', position: 'inside', node: { type: 'component', name: 'v-btn', file: null } }]);
  });

  it('two components with the same name show their folder and stay distinct', async () => {
    const wrapper = await setup();
    ext({
      type: 'palette',
      components: [
        { name: 'Button', file: 'src/admin/Button.vue' },
        { name: 'Button', file: 'src/components/Button.vue' },
      ],
      library: null,
    });
    await flushPromises();
    expect(item(wrapper, 'src/admin/Button.vue').text()).toContain('Button (src/admin)');
    expect(item(wrapper, 'src/components/Button.vue').text()).toContain('Button (src/components)');
  });

  it('switches tabs with the arrow keys', async () => {
    const wrapper = await setup();
    await wrapper.get('[role=tab][data-tab=components]').trigger('keydown', { key: 'ArrowLeft' });
    expect(wrapper.get('[role=tab][data-tab=layers]').attributes('aria-selected')).toBe('true');
  });
});
