import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readFile, rm } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, createServer, type ViteDevServer } from 'vite';
import codeframe from '../src/index.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseRuntimeInfo, type RuntimeInfo, type SourceEntry } from '@codeframe/core';
// The extension's real client code, against this real server (the contract between the two packages).
import { fetchMap, probe, type FetchLike } from '../../extension/src/runtime-service.js';

const fixtureSource = fileURLToPath(new URL('../../../fixtures/vue-vite', import.meta.url));
// A private copy next to the committed fixture (same depth, so the config's relative plugin import
// and the root node_modules still resolve). Never touches the committed fixture or its dev server.
const fixture = join(dirname(fixtureSource), `.tmp-plugin-test-${randomBytes(6).toString('hex')}`);
const rmDir = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const configFile = join(fixture, 'vite.config.ts');
const runtimeFile = join(fixture, '.codeframe/runtime.json');

let server: ViteDevServer;
let url: string;
let info: RuntimeInfo;
let closed = false;

beforeAll(async () => {
  cpSync(fixtureSource, fixture, {
    recursive: true,
    filter: (src) => !src.split(sep).some((part) => part === 'node_modules' || part === '.codeframe'),
  });
  server = await createServer({ root: fixture, configFile, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
  info = parseRuntimeInfo(JSON.parse(await readFile(runtimeFile, 'utf8')))!;
});

afterAll(async () => {
  if (!closed) await server.close();
  await rmDir(fixture);
});

describe('codeframe vite plugin', () => {
  it('writes runtime.json on listen', async () => {
    expect(info).toMatchObject({ framework: 'vue-vite', pid: process.pid });
    expect(info.token).toMatch(/^[0-9a-f]{32}$/);
    expect(await readFile(join(fixture, '.codeframe/.gitignore'), 'utf8')).toBe('*\n');
  });

  it('serves ping', async () => {
    const body = (await (await fetch(`${url}__codeframe/ping`)).json()) as { version: string };
    expect(body.version).toBe(info.pluginVersion);
  });

  it('serves the map only with token', async () => {
    await server.transformRequest('/src/App.vue');
    expect((await fetch(`${url}__codeframe/map`)).status).toBe(403);
    const entries = (await (await fetch(`${url}__codeframe/map`, { headers: { 'x-codeframe-token': info.token } })).json()) as SourceEntry[];
    expect(entries.some((e) => e.file === 'src/App.vue')).toBe(true);
  });

  it('instruments vue and injects runtime', async () => {
    const r = await server.transformRequest('/src/App.vue');
    expect(r!.code).toContain('data-cf');
    expect(r!.code).toContain('virtual:codeframe/runtime');
  });

  it('virtual runtime module starts the runtime with the token', async () => {
    const r = await server.transformRequest('virtual:codeframe/runtime');
    expect(r!.code).toContain('startRuntime');
    expect(r!.code).toContain(info.token);
  });

  it('writes origins without a trailing slash, so the extension can join paths', () => {
    expect(info.viteUrl).toBe(new URL(url).origin);
    expect(info.appUrl).toBe(new URL(url).origin);
  });

  it('the extension probe and map fetch work against the live server', async () => {
    const realFetch = fetch as unknown as FetchLike;
    const p = await probe(fixture, { readFile: (f) => readFile(f, 'utf8'), isPidAlive: () => true, fetch: realFetch });
    expect(p.vitePing).toEqual({ ok: true, version: info.pluginVersion });
    expect(p.app).toMatchObject({ ok: true, status: 200, frameBlocked: false });
    await server.transformRequest('/src/App.vue');
    const entries = await fetchMap(p.runtime!, realFetch);
    expect(entries.some((e) => e.file === 'src/App.vue')).toBe(true);
  });

  it('removes runtime.json on close', async () => {
    await server.close();
    closed = true;
    expect(existsSync(runtimeFile)).toBe(false);
  });

  it('does nothing in build', async () => {
    const out = await build({ root: fixture, configFile, logLevel: 'silent', build: { write: false } });
    expect(JSON.stringify(out)).not.toContain('data-cf');
    expect(existsSync(runtimeFile)).toBe(false);
  });
});

describe('transform details', () => {
  const [instrument, runtime] = codeframe() as [any, any];
  instrument.configResolved({ root: fixture });
  const sfc = '<template><div>x</div></template>\n<script setup>\nconst a = 1;\n</script>\n';

  it('skips node_modules .vue files in both transforms', () => {
    const id = '/p/node_modules/lib/A.vue';
    expect(instrument.transform(sfc, id)).toBeNull();
    expect(runtime.transform(sfc, id)).toBeNull();
  });

  it('returns a source map from the instrumentation', () => {
    const r = instrument.transform(sfc, join(fixture, 'src/A.vue'));
    expect(r.code).toContain('data-cf');
    expect(r.map).toBeTruthy();
  });

  it('keeps line numbers by appending the runtime import', () => {
    const r = runtime.transform(sfc, join(fixture, 'src/A.vue'));
    expect(r.code.startsWith(sfc)).toBe(true);
    expect(r.code).toContain('virtual:codeframe/runtime');
  });

  it('drops stale map entries when a file stops being instrumentable', () => {
    const file = join(fixture, 'src/B.vue');
    expect(instrument.transform(sfc, file)).toBeTruthy();
    instrument.transform('<template><div></template>', file);
    expect(instrument.transform('<template><div></template>', file)).toBeNull();
  });
});

describe('laravel project', () => {
  it('writes the APP_URL from .env as appUrl, without a trailing slash', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cf-laravel-'));
    writeFileSync(join(root, 'artisan'), '');
    writeFileSync(join(root, 'composer.json'), JSON.stringify({ require: { 'laravel/framework': '^12.0' } }));
    writeFileSync(join(root, '.env'), 'APP_URL=http://passeweb.test:8000/\n');
    const s = await createServer({ root, configFile: false, plugins: [codeframe()], logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
    try {
      await s.listen();
      const rt = parseRuntimeInfo(JSON.parse(await readFile(join(root, '.codeframe/runtime.json'), 'utf8')))!;
      expect(rt).toMatchObject({ framework: 'laravel-inertia', appUrl: 'http://passeweb.test:8000', viteUrl: new URL(s.resolvedUrls!.local[0]!).origin });
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

describe('project outside the codeframe repo', () => {
  it('the injected runtime resolves without @codeframe/runtime in the project', async () => {
    // A bare root in the OS temp dir: no node_modules, so only the plugin can find its runtime.
    const root = mkdtempSync(join(tmpdir(), 'cf-outside-'));
    writeFileSync(join(root, 'index.html'), '<div id="app"></div>');
    const s = await createServer({ root, configFile: false, plugins: [codeframe()], logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
    try {
      await s.listen();
      const virtual = await s.transformRequest('virtual:codeframe/runtime');
      expect(virtual!.code).toContain('startRuntime');
      const importUrl = /from\s+"([^"]+)"/.exec(virtual!.code)?.[1];
      expect(importUrl).toMatch(/^\/@fs\//);
      const origin = new URL(s.resolvedUrls!.local[0]!).origin;
      const res = await fetch(new URL(importUrl!, origin));
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('function startRuntime');
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it('does not inject the browser runtime into SSR transforms', () => {
    const [, runtime] = codeframe() as [any, any];
    const sfc = '<template><div>x</div></template>\n';
    expect(runtime.transform(sfc, '/p/src/A.vue', { ssr: true })).toBeNull();
    expect(runtime.transform(sfc, '/p/src/A.vue').code).toContain('virtual:codeframe/runtime');
  });
});
