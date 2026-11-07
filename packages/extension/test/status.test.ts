import { describe, expect, it, vi } from 'vitest';
import type { RuntimeInfo, StatusItem } from '@codeframe/core';
import { computeStatus } from '../src/status.js';
import { isGitTracked, readGitState } from '../src/git-status.js';
import type { ProbeResult } from '../src/runtime-service.js';

const base: RuntimeInfo = { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:8000', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 't' };
const mk = (over: Partial<ProbeResult> = {}, rt: Partial<RuntimeInfo> = {}): ProbeResult => ({
  runtime: { ...base, ...rt },
  pidAlive: true,
  pluginDeclared: true,
  vitePing: { ok: true, version: '0.1.0' },
  app: { ok: true, status: 200, frameBlocked: false },
  ...over,
});
const clean = { kind: 'clean' as const };
const laravelOk = mk({ session: { ok: true } }, { framework: 'laravel-inertia' });
const item = (l: StatusItem[], id: StatusItem['id']) => l.find((i) => i.id === id)!;

describe('computeStatus', () => {
  it('vue-vite has a single system item', () => {
    expect(computeStatus(mk(), clean, '0.1.0').map((i) => i.id)).toEqual(['system', 'plugin', 'git']);
    expect(item(computeStatus(mk(), clean, '0.1.0'), 'system').level).toBe('ok');
  });
  it('laravel splits app and vite', () => {
    expect(computeStatus(laravelOk, clean, '0.1.0').map((i) => i.id)).toEqual(['app', 'vite', 'plugin', 'git']);
  });
  it('session cookie needs fix', () => {
    expect(computeStatus({ ...laravelOk, session: { ok: false } }, clean, '0.1.0')[0]).toMatchObject({ id: 'app', level: 'warn', action: 'applySessionFix' });
  });
  it('session fix is offered only in a secure context (https or localhost)', () => {
    const at = (appUrl: string) => computeStatus({ ...mk({ session: { ok: false } }, { framework: 'laravel-inertia', appUrl }) }, clean, '0.1.0')[0];
    expect(at('https://passeweb.test')).toMatchObject({ detailKey: 'status.app.session', action: 'applySessionFix' });
    expect(at('http://127.0.0.1:8000')).toMatchObject({ detailKey: 'status.app.session', action: 'applySessionFix' });
    const insecure = at('http://passeweb.test:8000');
    expect(insecure).toMatchObject({ id: 'app', level: 'warn', detailKey: 'status.app.sessionNeedsSecure' });
    expect(insecure.action).toBeUndefined();
  });
  it('plugin major mismatch warns', () => {
    expect(item(computeStatus(mk({}, { pluginVersion: '1.0.0' }), clean, '0.1.0'), 'plugin').level).toBe('warn');
  });
  it('while the major is 0, the minor must match too', () => {
    const lv = (plugin: string, ext: string) => item(computeStatus(mk({}, { pluginVersion: plugin }), clean, ext), 'plugin').level;
    expect(lv('0.2.0', '0.1.0')).toBe('warn');
    expect(lv('0.1.7', '0.1.0')).toBe('ok');
    expect(lv('1.3.0', '1.0.0')).toBe('ok');
  });
  it('frame blocked is an error with detail', () => {
    const p = mk({ app: { ok: true, status: 200, frameBlocked: true } });
    expect(item(computeStatus(p, clean, '0.1.0'), 'system').detailKey).toBe('status.system.frameBlocked');
    expect(item(computeStatus(p, clean, '0.1.0'), 'system').level).toBe('error');
  });
  it('no runtime file is stopped', () => {
    const p = mk({ runtime: null, pidAlive: false, vitePing: { ok: false }, app: { ok: false, frameBlocked: false } });
    expect(computeStatus(p, clean, '0.1.0')[0]).toMatchObject({ id: 'system', level: 'error', action: 'runDev' });
  });
  it('git levels', () => {
    const lv = (kind: 'clean' | 'dirty' | 'conflict' | 'none') => item(computeStatus(mk(), { kind }, '0.1.0'), 'git').level;
    expect([lv('clean'), lv('dirty'), lv('conflict'), lv('none')]).toEqual(['ok', 'ok', 'error', 'off']);
  });
});

describe('computeStatus fixes', () => {
  it('plugin not declared and nothing running is a red installPlugin', () => {
    const p = mk({ runtime: null, pidAlive: false, pluginDeclared: false, vitePing: { ok: false }, app: { ok: false, frameBlocked: false } });
    expect(item(computeStatus(p, clean, '0.1.0'), 'plugin')).toMatchObject({ level: 'error', detailKey: 'status.plugin.missing', action: 'installPlugin' });
  });
  it('a live runtime that answers the ping means the plugin is installed, declared or not', () => {
    expect(item(computeStatus(mk({ pluginDeclared: false }), clean, '0.1.0'), 'plugin')).toMatchObject({ level: 'ok', detailKey: 'status.plugin.ok' });
    expect(item(computeStatus(mk({ pluginDeclared: false }, { pluginVersion: '0.2.0' }), clean, '0.1.0'), 'plugin')).toMatchObject({ level: 'warn', detailKey: 'status.plugin.mismatch' });
  });
  it('declared plugin with system stopped stays off', () => {
    const p = mk({ runtime: null, pidAlive: false, vitePing: { ok: false }, app: { ok: false, frameBlocked: false } });
    expect(item(computeStatus(p, clean, '0.1.0'), 'plugin')).toMatchObject({ level: 'off', detailKey: 'status.plugin.unknown' });
  });
  it('pid alive but ping failing is stopped', () => {
    expect(item(computeStatus(mk({ vitePing: { ok: false } }), clean, '0.1.0'), 'system')).toMatchObject({ level: 'error', action: 'runDev', detailKey: 'status.system.stopped' });
  });
  it('5xx is a warning, 4xx is fine', () => {
    expect(item(computeStatus(mk({ app: { ok: true, status: 500, frameBlocked: false } }), clean, '0.1.0'), 'system')).toMatchObject({ level: 'warn', detailKey: 'status.system.serverError' });
    expect(item(computeStatus(mk({ app: { ok: true, status: 503, frameBlocked: false } }, { framework: 'laravel-inertia' }), clean, '0.1.0'), 'app')).toMatchObject({ level: 'warn', detailKey: 'status.app.serverError' });
    expect(item(computeStatus(mk({ app: { ok: true, status: 401, frameBlocked: false } }), clean, '0.1.0'), 'system').level).toBe('ok');
  });
});

describe('readGitState', () => {
  const root = '/proj';
  it('git conflict', async () => {
    expect((await readGitState(root, async () => 'UU src/a.vue\n')).kind).toBe('conflict');
  });
  it('dirty', async () => {
    expect((await readGitState(root, async () => ' M a.vue\n')).kind).toBe('dirty');
  });
  it('clean', async () => {
    expect((await readGitState(root, async () => '')).kind).toBe('clean');
  });
  it('none when git fails', async () => {
    expect(
      (
        await readGitState(root, async () => {
          throw new Error('not a repo');
        })
      ).kind,
    ).toBe('none');
  });
});

describe('isGitTracked', () => {
  it('is true when git ls-files --error-unmatch succeeds for the file', async () => {
    const exec = vi.fn(async () => '.env\n');
    expect(await isGitTracked('/work/app', '.env', exec)).toBe(true);
    expect(exec).toHaveBeenCalledWith('/work/app', ['ls-files', '--error-unmatch', '--', '.env']);
  });
  it('is false when git fails (untracked file, or not a repository)', async () => {
    expect(await isGitTracked('/work/app', '.env', async () => Promise.reject(new Error('error: pathspec'))))
      .toBe(false);
  });
});
