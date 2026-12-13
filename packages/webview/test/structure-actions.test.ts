import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STYLE_PROPS, type InspectData, type SourceEntry, type TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { resetConfirmations } from '../src/confirmations';
import { messages, t } from '../src/i18n';
import { posted } from './vscode-stub';

const leaf = (key: string, ownId: string | undefined, useIds: string[] = []): TreeNode =>
  ownId === undefined ? { key, useIds, children: [] } : { key, ownId, useIds, children: [] };

const tree = (extra: TreeNode[] = []): TreeNode[] => [
  {
    key: 'root000#0',
    ownId: 'root000',
    useIds: [],
    children: [leaf('pp#0', 'pp'), leaf('bbn#0', 'bbroot', ['bb']), leaf('lili#0', 'lili'), ...extra],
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
  entry('pp', 'p', 3),
  entry('bb', 'BaseButton', 4, { kind: 'component' }),
  entry('bbroot', 'button', 2, { file: 'src/components/BaseButton.vue' }),
  entry('lili', 'li', 5, { inFor: true }),
  entry('newid', 'p', 6),
];

function styles(display = 'block'): InspectData['styles'] {
  const s = {} as InspectData['styles'];
  for (const p of STYLE_PROPS) s[p] = '0px';
  return { ...s, display, 'font-weight': '400' };
}
const data = (over: Partial<InspectData> = {}): InspectData => ({ styles: styles(), classes: [], text: 'Hi', components: [], owner: null, parent: null, ...over });

const ext = (msg: unknown) => window.dispatchEvent(new MessageEvent('message', { data: msg, origin: window.location.origin }));
const edits = () => posted.filter((m): m is { type: 'edit'; requestId: number; op: unknown } => (m as { type: string }).type === 'edit');
const ops = () => edits().map((m) => m.op);

describe('structure actions', () => {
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
    fromRuntime({ type: 'cf:tree', tree: tree() });
    await flushPromises();
    await wrapper.get('[data-test=mode-edit]').trigger('click');
    await wrapper.get(`[role=treeitem][data-key="${key}"]`).trigger('click');
    await flushPromises();
    fromRuntime({ type: 'cf:inspected', key, data: inspected });
    await flushPromises();
    return { w: wrapper, runtimePost, fromRuntime };
  }

  const key = (init: KeyboardEventInit) => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  async function reply(ok: boolean, extra: Record<string, unknown> = {}) {
    const last = edits().at(-1)!;
    ext({ type: 'editResult', requestId: last.requestId, ok, ...extra });
    await flushPromises();
  }

  it('Delete in the panel deletes the use of a component root', async () => {
    const { w } = await select('bbn#0');
    const button = w.get('[data-test=structure-delete]');
    expect(button.attributes('aria-label')).toBe(t('structure.delete'));
    expect(button.attributes('title')).toContain('Delete');
    await button.trigger('click');
    expect(ops()).toEqual([{ kind: 'delete', id: 'bb' }]);
  });

  it('the Delete key does the same', async () => {
    await select('bbn#0');
    key({ key: 'Delete' });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'delete', id: 'bb' }]);
  });

  it('a v-for item warns before it is deleted', async () => {
    const { w } = await select('lili#0');
    await w.get('[data-test=structure-delete]').trigger('click');
    expect(ops()).toEqual([]);
    expect(w.get('[data-test=notice-pending]').text()).toContain(t('notice.for'));
    await w.get('[data-test=notice-pending-confirm]').trigger('click');
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'delete', id: 'lili' }]);
  });

  it('selects the result when the tree brings it', async () => {
    const { w, fromRuntime, runtimePost } = await select('pp#0');
    await w.get('[data-test=structure-duplicate]').trigger('click');
    expect(ops()).toEqual([{ kind: 'duplicate', id: 'pp' }]);
    await reply(true, { selectId: 'newid' });
    runtimePost.mockClear();
    fromRuntime({ type: 'cf:tree', tree: tree([leaf('new#0', 'newid')]) });
    await flushPromises();
    expect(runtimePost).toHaveBeenCalledWith({ type: 'cf:inspect', key: 'new#0' }, 'http://localhost:5173');
  });

  it('an unused import is offered for removal, even without a selection', async () => {
    const { w } = await select('bbn#0');
    await w.get('[data-test=structure-delete]').trigger('click');
    await reply(true, { unusedImport: 'BaseButton' });
    const notice = w.get('[data-test=notice-unused-import]');
    expect(notice.text()).toContain('BaseButton');
    await notice.get('[data-test=notice-remove-import]').trigger('click');
    await flushPromises();
    const op = ops().at(-1) as { kind: string; id: string; name: string };
    expect(op.kind).toBe('removeImport');
    expect(op.name).toBe('BaseButton');
    expect(entries.find((e) => e.id === op.id)?.file).toBe('src/App.vue');
    await reply(true);
    expect(w.find('[data-test=notice-unused-import]').exists()).toBe(false);
  });

  it('the unused-import notice stays after the deleted element leaves the selection', async () => {
    const { w, fromRuntime } = await select('bbn#0');
    await w.get('[data-test=structure-delete]').trigger('click');
    await reply(true, { unusedImport: 'BaseButton' });
    fromRuntime({ type: 'cf:tree', tree: [{ key: 'root000#0', ownId: 'root000', useIds: [], children: [leaf('pp#0', 'pp')] }] });
    await flushPromises();
    expect(w.find('[data-test=section-structure]').exists()).toBe(false);
    await w.get('[data-test=notice-unused-dismiss]').trigger('click');
    expect(w.find('[data-test=notice-unused-import]').exists()).toBe(false);
  });

  it('undo clears the unused-import notice', async () => {
    const { w } = await select('bbn#0');
    await w.get('[data-test=structure-delete]').trigger('click');
    await reply(true, { unusedImport: 'BaseButton' });
    ext({ type: 'history', state: { canUndo: true, canRedo: false, undoLabel: 'Delete', redoLabel: null } });
    await flushPromises();
    expect(w.find('[data-test=notice-unused-import]').exists()).toBe(true);
    key({ key: 'z', ctrlKey: true });
    await flushPromises();
    expect(w.find('[data-test=notice-unused-import]').exists()).toBe(false);
  });

  it('a failed removeImport with nothing selected explains why', async () => {
    const { w, fromRuntime } = await select('bbn#0');
    await w.get('[data-test=structure-delete]').trigger('click');
    await reply(true, { unusedImport: 'BaseButton' });
    fromRuntime({ type: 'cf:tree', tree: [{ key: 'root000#0', ownId: 'root000', useIds: [], children: [leaf('pp#0', 'pp')] }] });
    await flushPromises();
    await w.get('[data-test=notice-remove-import]').trigger('click');
    await flushPromises();
    expect(ops().at(-1)).toMatchObject({ kind: 'removeImport' });
    await reply(false, { reason: 'dirty', detail: null });
    expect(w.get('[data-test=notice-failure]').text()).toContain('App.vue');
  });

  it('the wrap menu is a disclosure: pick Grid, Escape closes and focuses the trigger', async () => {
    const { w } = await select('pp#0');
    const trigger = w.get('[data-test=structure-wrap]');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(w.find('[role=menu]').exists()).toBe(false);
    await w.get('[data-test=structure-wrap-grid]').trigger('click');
    expect(ops()).toEqual([{ kind: 'wrap', id: 'pp', layout: 'grid' }]);
    await trigger.trigger('click');
    await w.get('[data-test=structure-wrap-grid]').trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger.element);
  });

  it('a repeated keydown sends nothing', async () => {
    await select('pp#0');
    key({ key: 'Delete', repeat: true });
    key({ key: 'ArrowDown', altKey: true, repeat: true });
    key({ key: 'd', ctrlKey: true, repeat: true });
    await flushPromises();
    expect(ops()).toEqual([]);
  });

  it('Alt+ArrowDown moves after the next sibling', async () => {
    await select('pp#0');
    key({ key: 'ArrowDown', altKey: true });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'move', id: 'pp', refId: 'bb', position: 'after' }]);
  });

  it('explains an ifChain failure', async () => {
    const { w } = await select('pp#0');
    await w.get('[data-test=structure-duplicate]').trigger('click');
    await reply(false, { reason: 'unsupported', detail: 'ifChain' });
    expect(w.get('[data-test=notice-failure]').text()).toContain(t('fail.detail.ifChain'));
    expect(t('fail.detail.ifChain')).toBe('This would split a v-if / v-else chain.');
  });

  it('explains an empty unwrap failure, in en and pt-BR', async () => {
    const { w } = await select('pp#0');
    await w.get('[data-test=structure-duplicate]').trigger('click');
    await reply(false, { reason: 'unsupported', detail: 'empty' });
    expect(w.get('[data-test=notice-failure]').text()).toContain('There is nothing inside to keep.');
    expect(messages['pt-BR']['fail.detail.empty']).toBe('Não há nada dentro para manter.');
  });

  it('a grid parent shows Column and sends grid-column', async () => {
    const { w } = await select('pp#0', data({ parent: { display: 'grid' } }));
    const input = w.get('[data-test=style-grid-column]');
    await input.setValue('1 / 3');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(ops()).toEqual([{ kind: 'setStyle', id: 'pp', property: 'grid-column', value: '1 / 3', state: null }]);
  });
});
