import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer, type ViteDevServer } from 'vite';
import codeframe from '../src/index.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseRuntimeInfo, type RuntimeInfo, type SourceEntry } from '@codeframe/core';

const fixture = fileURLToPath(new URL('../../../fixtures/vue-vite', import.meta.url));
const configFile = join(fixture, 'vite.config.ts');
const runtimeFile = join(fixture, '.codeframe/runtime.json');

let server: ViteDevServer;
let url: string;
let info: RuntimeInfo;
let closed = false;

beforeAll(async () => {
  server = await createServer({ root: fixture, configFile, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
  info = parseRuntimeInfo(JSON.parse(await readFile(runtimeFile, 'utf8')))!;
});

afterAll(async () => {
  if (!closed) await server.close();
  await rm(join(fixture, '.codeframe'), { recursive: true, force: true });
});

describe('codeframe vite plugin', () => {
  it('writes runtime.json on listen', async () => {
    expect(info).toMatchObject({ framework: 'vue-vite', pid: process.pid });
    expect(info.token).toMatch(/^[0-9a-f]{32}$/);
    expect(info.viteUrl).toBe(url);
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
