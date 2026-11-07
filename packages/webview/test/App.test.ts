import './vscode-stub';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App.vue';
import { t } from '../src/i18n';
import { posted } from './vscode-stub';

const runtime = { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173/', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 'tok' };
const ext = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));

describe('App', () => {
  let w: VueWrapper | undefined;
  afterEach(() => {
    w?.unmount();
    posted.length = 0;
    ext({ type: 'setLocale', locale: 'en' });
  });

  it('shows the stopped state instead of the canvas and runs dev from it', async () => {
    w = mount(App, { attachTo: document.body });
    ext({ type: 'state', items: [{ id: 'system', level: 'error', labelKey: 'status.system', detailKey: 'status.system.stopped', action: 'runDev' }], runtime: null });
    await flushPromises();
    expect(w.find('iframe').exists()).toBe(false);
    expect(w.text()).toContain(t('stopped.title'));
    await w.get('[data-test=run-dev]').trigger('click');
    expect(posted).toContainEqual({ type: 'runDev' });
  });

  it('starts in navigate mode; E toggles; inspector only in edit mode', async () => {
    w = mount(App, { attachTo: document.body });
    ext({ type: 'state', items: [{ id: 'system', level: 'ok', labelKey: 'status.system', detailKey: 'status.system.ok' }], runtime });
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
    expect(w.find('[data-test=inspector]').exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
    await flushPromises();
    expect(w.get('[data-test=mode-edit]').attributes('aria-pressed')).toBe('true');
    expect(w.find('[data-test=inspector]').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'E' }));
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
  });

  it('E does not toggle while typing or with modifiers', async () => {
    w = mount(App, { attachTo: document.body });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true }));
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    input.remove();
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').attributes('aria-pressed')).toBe('true');
  });

  it('E ignores key repeat', async () => {
    w = mount(App, { attachTo: document.body });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', repeat: true }));
    await flushPromises();
    expect(w.get('[data-test=mode-edit]').attributes('aria-pressed')).toBe('true');
  });

  it('follows setLocale from the extension', async () => {
    w = mount(App, { attachTo: document.body });
    ext({ type: 'setLocale', locale: 'pt-BR' });
    await flushPromises();
    expect(w.get('[data-test=mode-navigate]').text()).toBe('Navegar');
    expect(document.documentElement.lang).toBe('pt-BR');
  });

  it('status actions go to the extension', async () => {
    w = mount(App, { attachTo: document.body });
    ext({ type: 'state', items: [{ id: 'app', level: 'warn', labelKey: 'status.app', detailKey: 'status.app.session', action: 'applySessionFix' }], runtime });
    await flushPromises();
    await w.get('button[data-level=warn]').trigger('click');
    await w.get('[data-test=status-action]').trigger('click');
    expect(posted).toContainEqual({ type: 'applySessionFix' });
  });
});
