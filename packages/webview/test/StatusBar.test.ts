import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { StatusItem } from '@codeframe/core';
import StatusBar from '../src/components/StatusBar.vue';
import { t } from '../src/i18n';

const items: StatusItem[] = [
  { id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' },
  { id: 'vite', level: 'error', labelKey: 'status.vite', detailKey: 'status.vite.stopped', action: 'runDev' },
  { id: 'git', level: 'off', labelKey: 'status.git', detailKey: 'status.git.none' },
];

describe('StatusBar', () => {
  it('status shows icon and text, not color only', () => {
    const w = mount(StatusBar, { props: { items: [{ id: 'vite', level: 'error', labelKey: 'status.vite', detailKey: 'status.vite.stopped' }] } });
    expect(w.find('[data-level="error"] svg').exists()).toBe(true);
    expect(w.text()).toContain(t('status.vite.stopped'));
  });

  it('every item has a level, an icon and a visible label', () => {
    const w = mount(StatusBar, { props: { items } });
    const buttons = w.findAll('button[data-level]');
    expect(buttons.map((b) => b.attributes('data-level'))).toEqual(['ok', 'error', 'off']);
    for (const b of buttons) expect(b.find('svg').exists()).toBe(true);
    expect(buttons[1].text()).toContain(t('status.vite'));
  });

  it('clicking an item shows its detail and action', async () => {
    const w = mount(StatusBar, { props: { items } });
    expect(w.find('[data-test=status-detail]').exists()).toBe(false);
    await w.findAll('button[data-level]')[1].trigger('click');
    const detail = w.get('[data-test=status-detail]');
    expect(detail.text()).toContain(t('status.vite.stopped'));
    await detail.get('[data-test=status-action]').trigger('click');
    expect(w.emitted('action')).toEqual([['runDev']]);
  });

  it('an item without action shows no action button', async () => {
    const w = mount(StatusBar, { props: { items } });
    await w.findAll('button[data-level]')[0].trigger('click');
    expect(w.find('[data-test=status-detail]').exists()).toBe(true);
    expect(w.find('[data-test=status-action]').exists()).toBe(false);
  });

  it('Esc closes the detail', async () => {
    const w = mount(StatusBar, { props: { items } });
    await w.findAll('button[data-level]')[0].trigger('click');
    await w.get('[data-test=status-detail]').trigger('keydown', { key: 'Escape' });
    expect(w.find('[data-test=status-detail]').exists()).toBe(false);
  });
});
