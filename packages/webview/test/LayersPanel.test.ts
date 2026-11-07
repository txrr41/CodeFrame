import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SourceEntry, TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import LayersPanel from '../src/components/LayersPanel.vue';
import { t } from '../src/i18n';
import { posted } from './vscode-stub';

const tree: TreeNode[] = [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [
      { key: 'aaaaaaa#0', ownId: 'aaaaaaa', useIds: [], children: [] },
      { key: 'bbbbbbb#0', useIds: ['bbbbbbb'], children: [] },
    ],
  },
];

const entry = (id: string, tag: string, line: number, kind: SourceEntry['kind'] = 'element'): SourceEntry => ({
  id,
  file: 'src/App.vue',
  line,
  column: 3,
  tag,
  kind,
  inFor: false,
  inIf: false,
  inSlot: false,
});
const entries: SourceEntry[] = [entry('root000', 'main', 2), { ...entry('aaaaaaa', 'button', 5), inFor: true }, entry('bbbbbbb', 'BaseCard', 9, 'component')];
const byId = Object.fromEntries(entries.map((e) => [e.id, e]));

describe('LayersPanel', () => {
  it('lists nodes with their tags and emits select on click', async () => {
    const w = mount(LayersPanel, { props: { tree, entries: byId, selectedKey: null } });
    const items = w.findAll('[role=treeitem]');
    expect(items.map((i) => i.text())).toEqual(['main', 'button', 'BaseCard']);
    expect(items.map((i) => i.attributes('aria-level'))).toEqual(['1', '2', '2']);
    await items[1].trigger('click');
    expect(w.emitted('select')).toEqual([['aaaaaaa#0']]);
  });

  it('moves with the arrow keys', async () => {
    const w = mount(LayersPanel, { props: { tree, entries: byId, selectedKey: 'aaaaaaa#0' } });
    await w.get('[role=tree]').trigger('keydown', { key: 'ArrowDown' });
    await w.get('[role=tree]').trigger('keydown', { key: 'ArrowUp' });
    expect(w.emitted('select')).toEqual([['bbbbbbb#0'], ['root000#0']]);
  });

  it('shows an empty state without a tree', () => {
    const w = mount(LayersPanel, { props: { tree: [], entries: {}, selectedKey: null } });
    expect(w.find('[role=treeitem]').exists()).toBe(false);
    expect(w.text().length).toBeGreaterThan(0);
  });
});

describe('App selection', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    posted.length = 0;
  });

  const ext = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));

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
    const fromRuntime = (data: unknown) =>
      window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://localhost:5173', source: frame.contentWindow }));
    await wrapper.get('iframe').trigger('load');
    fromRuntime({ type: 'cf:ready', token: 'tok' });
    fromRuntime({ type: 'cf:tree', tree });
    await flushPromises();
    return { w: wrapper, runtimePost, fromRuntime };
  }

  async function selectNode(wrapper: VueWrapper, key: string) {
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    await wrapper.get(`[role=treeitem][data-key="${key}"]`).trigger('click');
    await flushPromises();
  }

  it('selecting does not open code', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    expect(posted).not.toContainEqual(expect.objectContaining({ type: 'requestSnippet' }));
    const inspector = w.get('[data-test=inspector]');
    expect(inspector.text()).toContain('src/App.vue:5');
    expect(inspector.text()).toContain('button');
    // Only the explicit button asks for the snippet.
    await w.get('[data-test=view-code]').trigger('click');
    expect(posted).toContainEqual({ type: 'requestSnippet', id: 'aaaaaaa' });
  });

  it('a snippetError reply frees View code and shows an inline message until the selection changes', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    await w.get('[data-test=view-code]').trigger('click');
    await flushPromises();
    expect(w.get('[data-test=view-code]').attributes('disabled')).toBeDefined();
    // A reply for another id is ignored.
    ext({ type: 'snippetError', id: 'bbbbbbb' });
    await flushPromises();
    expect(w.get('[data-test=view-code]').attributes('disabled')).toBeDefined();
    ext({ type: 'snippetError', id: 'aaaaaaa' });
    await flushPromises();
    expect(w.get('[data-test=view-code]').attributes('disabled')).toBeUndefined();
    expect(w.get('[data-test=code-error]').text()).toBe(t('code.error'));
    expect(w.get('[data-test=code-error]').attributes('role')).toBe('status');
    expect(w.find('[role=dialog]').exists()).toBe(false);
    await selectNode(w, 'root000#0');
    expect(w.find('[data-test=code-error]').exists()).toBe(false);
  });

  it('asking again clears the previous error', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    await w.get('[data-test=view-code]').trigger('click');
    ext({ type: 'snippetError', id: 'aaaaaaa' });
    await flushPromises();
    await w.get('[data-test=view-code]').trigger('click');
    await flushPromises();
    expect(w.find('[data-test=code-error]').exists()).toBe(false);
  });

  it('a runtime selection does not open code either', async () => {
    const { w, fromRuntime } = await mountApp();
    await w.get('[data-test=mode-edit]').trigger('click');
    fromRuntime({ type: 'cf:select', node: { key: 'bbbbbbb#0', useIds: ['bbbbbbb'] } });
    await flushPromises();
    expect(w.get('[role=treeitem][aria-selected=true]').attributes('data-key')).toBe('bbbbbbb#0');
    expect(posted).not.toContainEqual(expect.objectContaining({ type: 'requestSnippet' }));
    expect(w.find('[role=dialog]').exists()).toBe(false);
  });

  it('handshakes with the runtime and forwards tree changes', async () => {
    const { runtimePost } = await mountApp();
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:hello', token: 'tok' }, 'http://localhost:5173');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:setMode', mode: 'navigate' }, 'http://localhost:5173');
    expect(posted).toContainEqual({ type: 'ready' });
    expect(posted).toContainEqual({ type: 'treeChanged' });
  });

  it('selecting a layer asks the runtime to select it', async () => {
    const { w, runtimePost } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:setMode', mode: 'edit' }, 'http://localhost:5173');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:selectByKey', key: 'aaaaaaa#0' }, 'http://localhost:5173');
  });

  it('a layer click in navigate mode switches to edit and selects it', async () => {
    const { w, runtimePost } = await mountApp();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
    await w.get('[role=treeitem][data-key="aaaaaaa#0"]').trigger('click');
    await flushPromises();
    expect(w.get('[data-test=mode-edit]').attributes('aria-pressed')).toBe('true');
    expect(w.get('[role=treeitem][aria-selected=true]').attributes('data-key')).toBe('aaaaaaa#0');
    expect(w.get('[data-test=inspector]').text()).toContain('src/App.vue:5');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:setMode', mode: 'edit' }, 'http://localhost:5173');
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:selectByKey', key: 'aaaaaaa#0' }, 'http://localhost:5173');
  });

  it('E and Esc pressed inside the app (cf:key) work like the webview shortcuts', async () => {
    const { w, fromRuntime } = await mountApp();
    fromRuntime({ type: 'cf:key', key: 'e' });
    await flushPromises();
    expect(w.get('[data-test=mode-edit]').attributes('aria-pressed')).toBe('true');
    fromRuntime({ type: 'cf:select', node: { key: 'aaaaaaa#0', ownId: 'aaaaaaa', useIds: [] } });
    await flushPromises();
    fromRuntime({ type: 'cf:key', key: 'Escape' });
    await flushPromises();
    expect(w.get('[role=treeitem][aria-selected=true]').attributes('data-key')).toBe('root000#0');
    fromRuntime({ type: 'cf:key', key: 'e' });
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
  });

  it('cf:key from anything but the app iframe is ignored', async () => {
    const { w } = await mountApp();
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:key', key: 'e' }, origin: 'http://localhost:5173', source: window }));
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
  });

  it('arrow keys in navigate mode move from the kept selection and switch to edit', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    await w.get('[data-test=mode-navigate]').trigger('click');
    expect(w.find('[role=treeitem][aria-selected=true]').exists()).toBe(false);
    await w.get('[role=tree]').trigger('keydown', { key: 'ArrowDown' });
    await flushPromises();
    expect(w.get('[data-test=mode-edit]').attributes('aria-pressed')).toBe('true');
    expect(w.get('[role=treeitem][aria-selected=true]').attributes('data-key')).toBe('bbbbbbb#0');
  });

  it('re-handshakes when the token changes for the same app', async () => {
    const { runtimePost } = await mountApp();
    runtimePost.mockClear();
    ext({
      type: 'state',
      items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }],
      runtime: { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173/', pid: 2, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok2' },
    });
    await flushPromises();
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:hello', token: 'tok2' }, 'http://localhost:5173');
  });

  it('closing the peek returns focus to View code', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    const view = w.get('[data-test=view-code]').element as HTMLButtonElement;
    view.focus();
    await w.get('[data-test=view-code]').trigger('click');
    // A browser blurs a button when it becomes disabled.
    view.blur();
    ext({ type: 'snippet', id: 'aaaaaaa', file: 'src/App.vue', line: 5, startLine: 2, text: 'a\nb\nc\n<button/>' });
    await flushPromises();
    await w.get('[data-test=close]').trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(w.get('[data-test=view-code]').element);
  });

  it('Esc selects the parent', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    expect(w.get('[role=treeitem][aria-selected=true]').attributes('data-key')).toBe('root000#0');
  });

  it('ignores runtime messages from other sources or with a wrong token', async () => {
    const { w, fromRuntime } = await mountApp();
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'cf:tree', tree: [] }, origin: 'http://localhost:5173', source: window }));
    await flushPromises();
    expect(w.findAll('[role=treeitem]')).toHaveLength(3);
    // A new page load needs a new valid handshake before anything is trusted.
    await w.get('iframe').trigger('load');
    fromRuntime({ type: 'cf:ready', token: 'wrong' });
    fromRuntime({ type: 'cf:tree', tree: [] });
    await flushPromises();
    expect(w.findAll('[role=treeitem]')).toHaveLength(3);
    fromRuntime({ type: 'cf:ready', token: 'tok' });
    fromRuntime({ type: 'cf:tree', tree: [] });
    await flushPromises();
    expect(w.findAll('[role=treeitem]')).toHaveLength(0);
  });

  it('view code opens the peek from the snippet reply; peek actions go to the extension', async () => {
    const { w } = await mountApp();
    await selectNode(w, 'aaaaaaa#0');
    await w.get('[data-test=view-code]').trigger('click');
    ext({ type: 'snippet', id: 'aaaaaaa', file: 'src/App.vue', line: 5, startLine: 2, text: 'a\nb\nc\n<button/>' });
    await flushPromises();
    await w.get('[data-test=open]').trigger('click');
    expect(posted).toContainEqual({ type: 'openInEditor', file: 'src/App.vue', line: 5, column: 3 });
    await w.get('[data-test=copy]').trigger('click');
    expect(posted).toContainEqual({ type: 'copyPath', file: 'src/App.vue', line: 5 });
  });
});
