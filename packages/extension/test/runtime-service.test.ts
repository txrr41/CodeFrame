import { describe, expect, it } from 'vitest';
import type { RuntimeInfo } from '@codeframe/core';
import { fetchMap, probe, type FetchLike } from '../src/runtime-service.js';
import { computeStatus } from '../src/status.js';

const info: RuntimeInfo = { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173', pid: 42, pluginVersion: '0.1.0', framework: 'vue-vite', token: 't' };
const rejecting: FetchLike = async () => {
  throw new Error('down');
};
const res = (status: number, headers: Record<string, string> = {}, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
  json: async () => body,
});

describe('probe', () => {
  it('stale runtime file reports vite stopped', async () => {
    const p = await probe('/proj', { readFile: async () => JSON.stringify(info), isPidAlive: () => false, fetch: rejecting });
    expect(p.pidAlive).toBe(false);
    expect(computeStatus(p, { kind: 'clean' }, '0.1.0').find((i) => i.id === 'system')).toMatchObject({ level: 'error', action: 'runDev' });
  });
  it('missing runtime file gives null runtime', async () => {
    const p = await probe('/proj', {
      readFile: async () => {
        throw new Error('ENOENT');
      },
      isPidAlive: () => true,
      fetch: rejecting,
    });
    expect(p.runtime).toBeNull();
  });
  it('detects frame blocking and ping version', async () => {
    const fetch: FetchLike = async (url) => (url.endsWith('/__codeframe/ping') ? res(200, {}, { version: '0.1.0' }) : res(200, { 'x-frame-options': 'DENY' }));
    const p = await probe('/proj', { readFile: async () => JSON.stringify(info), isPidAlive: () => true, fetch });
    expect(p.vitePing).toEqual({ ok: true, version: '0.1.0' });
    expect(p.app).toMatchObject({ ok: true, frameBlocked: true });
    const csp: FetchLike = async (url) => (url.includes('__codeframe') ? res(200, {}, { version: '0.1.0' }) : res(200, { 'content-security-policy': "frame-ancestors 'none'" }));
    expect((await probe('/proj', { readFile: async () => JSON.stringify(info), isPidAlive: () => true, fetch: csp })).app.frameBlocked).toBe(true);
  });
  it('checks the session cookie on laravel', async () => {
    const lv = { ...info, framework: 'laravel-inertia' as const };
    const readFile = async (f: string) => (f.endsWith('runtime.json') ? JSON.stringify(lv) : 'SESSION_SAME_SITE=none\nSESSION_SECURE_COOKIE=true');
    const p = await probe('/proj', { readFile, isPidAlive: () => true, fetch: async () => res(200, {}, { version: '0.1.0' }) });
    expect(p.session).toEqual({ ok: true });
  });
  it('any http status means reachable', async () => {
    for (const st of [401, 404, 302, 500]) {
      const p = await probe('/proj', { readFile: async () => JSON.stringify(info), isPidAlive: () => true, fetch: async () => res(st) });
      expect(p.app).toMatchObject({ ok: true, status: st });
    }
  });
  it('reads pluginDeclared from package.json', async () => {
    const mkRead = (pkg: string | null) => async (f: string) => {
      if (f.endsWith('package.json')) {
        if (pkg === null) throw new Error('ENOENT');
        return pkg;
      }
      throw new Error('ENOENT');
    };
    const d = (pkg: string | null) => probe('/proj', { readFile: mkRead(pkg), isPidAlive: () => true, fetch: rejecting });
    expect((await d('{"devDependencies":{"@codeframe/vite-plugin":"^0.1.0"}}')).pluginDeclared).toBe(true);
    expect((await d('{"dependencies":{"@codeframe/vite-plugin":"^0.1.0"}}')).pluginDeclared).toBe(true);
    expect((await d('{"dependencies":{}}')).pluginDeclared).toBe(false);
    expect((await d('not json')).pluginDeclared).toBe(false);
    expect((await d(null)).pluginDeclared).toBe(false);
  });
  it('joins the endpoint paths whatever trailing slash or path viteUrl has', async () => {
    for (const viteUrl of ['http://localhost:5173', 'http://localhost:5173/', 'http://localhost:5173/base/']) {
      const seen: string[] = [];
      const fetch: FetchLike = async (u, init) => {
        seen.push(u);
        if (u === 'http://localhost:5173/__codeframe/ping') return res(200, {}, { version: '0.1.0' });
        if (u === 'http://localhost:5173/__codeframe/map' && init?.headers?.['x-codeframe-token'] === 't') return res(200, {}, []);
        return res(404);
      };
      const rt = { ...info, viteUrl };
      const p = await probe('/proj', { readFile: async () => JSON.stringify(rt), isPidAlive: () => true, fetch });
      expect(p.vitePing.ok, viteUrl).toBe(true);
      await expect(fetchMap(rt, fetch)).resolves.toEqual([]);
      expect(seen.filter((u) => u.includes('//__codeframe'))).toEqual([]);
    }
  });
  it('frameBlocked ignores permissive headers', async () => {
    const blocked = async (h: Record<string, string>) =>
      (await probe('/proj', { readFile: async () => JSON.stringify(info), isPidAlive: () => true, fetch: async (u) => (u.includes('__codeframe') ? res(200, {}, {}) : res(200, h)) })).app.frameBlocked;
    expect(await blocked({ 'content-security-policy': 'frame-ancestors *' })).toBe(false);
    expect(await blocked({ 'content-security-policy': 'frame-ancestors vscode-webview: https://x.y' })).toBe(false);
    expect(await blocked({ 'x-frame-options': 'ALLOWALL' })).toBe(false);
    expect(await blocked({ 'x-frame-options': 'SAMEORIGIN' })).toBe(true);
  });
});
