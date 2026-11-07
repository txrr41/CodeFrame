import './vscode-stub';
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import type { SourceEntry, TreeNode } from '@codeframe/core';
import App from '../src/App.vue';
import { posted } from './vscode-stub';

const entry = (id: string, tag: string, file: string, line: number, kind: SourceEntry['kind']): SourceEntry => ({
  id, file, line, column: 3, tag, kind, inFor: false, inIf: false, inSlot: false,
});
// <div> is the root of Inner.vue; Outer.vue uses <Inner>; Page.vue uses <Outer>.
const entries = [
  entry('divaaaa', 'div', 'src/Inner.vue', 2, 'element'),
  entry('useinnr', 'Inner', 'src/Outer.vue', 2, 'component'),
  entry('useoutr', 'Outer', 'src/Page.vue', 4, 'component'),
];
const node = { key: 'divaaaa#0', ownId: 'divaaaa', useIds: ['useoutr', 'useinnr'] };
const tree: TreeNode[] = [{ ...node, children: [] }];

it('the overlay label and the inspector use the same id (own id first), and list every use site', async () => {
  const w = mount(App, { attachTo: document.body });
  const ext = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));
  ext({ type: 'setLocale', locale: 'en' });
  ext({
    type: 'state',
    items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }],
    runtime: { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok' },
  });
  ext({ type: 'map', entries });
  await flushPromises();
  const frame = w.get('iframe').element as HTMLIFrameElement;
  const fromRuntime = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, origin: 'http://localhost:5173', source: frame.contentWindow }));
  await w.get('iframe').trigger('load');
  fromRuntime({ type: 'cf:ready', token: 'tok' });
  fromRuntime({ type: 'cf:tree', tree });
  await w.get('[data-test=mode-edit]').trigger('click');
  fromRuntime({ type: 'cf:select', node });
  fromRuntime({ type: 'cf:rect', key: node.key, rect: { x: 1, y: 2, width: 3, height: 4 } });
  await flushPromises();

  expect(w.get('.cf-overlay__tag').text()).toBe('div');
  const inspector = w.get('[data-test=inspector]');
  expect(inspector.text()).toContain('src/Inner.vue:2');
  const uses = inspector.findAll('.cf-inspector__use-list li').map((li) => li.text());
  expect(uses).toEqual(['Outer src/Page.vue:4', 'Inner src/Outer.vue:2'].map((s) => s.replace(' ', '')));
  w.unmount();
  posted.length = 0;
});
