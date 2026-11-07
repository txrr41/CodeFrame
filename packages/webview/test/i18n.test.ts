import { afterEach, describe, expect, it } from 'vitest';
import { messages, setLocale, t } from '../src/i18n';

// Every labelKey/detailKey emitted by computeStatus (Task 6 report, fix round 1).
const STATUS_KEYS = [
  'status.system',
  'status.app',
  'status.vite',
  'status.plugin',
  'status.git',
  'status.system.stopped',
  'status.system.appUnreachable',
  'status.system.frameBlocked',
  'status.system.serverError',
  'status.system.ok',
  'status.app.unreachable',
  'status.app.frameBlocked',
  'status.app.serverError',
  'status.app.session',
  'status.app.sessionNeedsSecure',
  'status.app.ok',
  'status.vite.stopped',
  'status.vite.ok',
  'status.plugin.missing',
  'status.plugin.unknown',
  'status.plugin.mismatch',
  'status.plugin.ok',
  'status.git.conflict',
  'status.git.none',
  'status.git.clean',
  'status.git.dirty',
];

describe('i18n', () => {
  afterEach(() => setLocale('en'));

  it('pt-BR and fallback', () => {
    setLocale('pt-br');
    expect(t('code.view')).toBe('Ver código');
    setLocale('fr');
    expect(t('code.view')).toBe('View code');
  });

  it('returns the key itself when it is missing', () => {
    expect(t('nope.missing')).toBe('nope.missing');
  });

  it('interpolates params', () => {
    expect(t('inspector.fileLine', { file: 'src/App.vue', line: 12 })).toBe('src/App.vue:12');
  });

  it.each(['en', 'pt-BR'])('resolves every status key in %s', (locale) => {
    setLocale(locale);
    for (const key of STATUS_KEYS) expect(t(key), key).not.toBe(key);
  });

  it('pt-BR is a real translation of the status texts', () => {
    setLocale('en');
    const en = STATUS_KEYS.map((k) => t(k));
    setLocale('pt-BR');
    const pt = STATUS_KEYS.map((k) => t(k));
    expect(pt.filter((v, i) => v !== en[i]).length).toBeGreaterThan(STATUS_KEYS.length / 2);
  });

  it('en and pt-BR have the same keys', async () => {
    const { messages } = await import('../src/i18n');
    expect(Object.keys(messages['pt-BR']).sort()).toEqual(Object.keys(messages.en).sort());
  });
});

describe('code.error', () => {
  it('exists in en and pt-BR', () => {
    expect(messages.en['code.error']).toBeTruthy();
    expect(messages['pt-BR']['code.error']).toBeTruthy();
    expect(messages['pt-BR']['code.error']).not.toBe(messages.en['code.error']);
  });
});
