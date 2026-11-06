// Starts the fixture's Vite dev server in-process and checks the Codeframe plugin end to end.
// Run after `npm run build` (the plugin imports the built workspace packages).
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = join(repo, 'fixtures', 'vue-vite');
const pluginPath = join(repo, 'packages', 'vite-plugin', 'src', 'index.ts').split(String.fromCharCode(92)).join('/');

const log = (msg) => console.log(`ok - ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const runtimeFile = (root) => join(root, '.codeframe', 'runtime.json');

async function waitFor(fn, what, timeout = 15000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (err) {
      last = err;
    }
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${what}${last ? `: ${last}` : ''}`);
}

async function start(root, useFixtureConfig) {
  let server;
  if (useFixtureConfig) {
    server = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'warn', optimizeDeps: { noDiscovery: true }, server: { port: 0, strictPort: false, host: '127.0.0.1' } });
  } else {
    server = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'warn', optimizeDeps: { noDiscovery: true }, server: { port: 0, host: '127.0.0.1' } });
  }
  await server.listen();
  const info = await waitFor(() => existsSync(runtimeFile(root)) && JSON.parse(readFileSync(runtimeFile(root), 'utf8')), 'runtime.json');
  return { server, info };
}

const norm = (p) => p.split(String.fromCharCode(92)).join('/');
const ids = (text) => [...text.matchAll(/data-cf"?[=: ]+"([^"]+)"/g)].map((m) => m[1]);
const get = (info, path, headers) => fetch(new URL(path, info.viteUrl), { headers });
const getMap = async (info) => {
  const res = await get(info, '/__codeframe/map', { 'x-codeframe-token': info.token });
  assert.equal(res.status, 200);
  return res.json();
};

async function checkMain() {
  const { server, info } = await start(fixture, true);
  try {
    assert.equal(info.framework, 'vue-vite');
    assert.ok(info.token && info.viteUrl);
    log('runtime.json written with framework vue-vite');

    const ping = await get(info, '/__codeframe/ping');
    assert.equal(ping.status, 200);
    assert.ok((await ping.json()).version);
    log('/__codeframe/ping responds');

    assert.equal((await get(info, '/__codeframe/map')).status, 403);
    log('/__codeframe/map rejects a missing token');

    const page = await (await get(info, '/')).text();
    assert.ok(page.includes('/src/main.ts'));
    const app = await (await get(info, '/src/App.vue')).text();
    assert.ok(ids(app).length > 0, 'App.vue has no data-cf ids');
    const btn = await (await get(info, '/src/components/BaseButton.vue')).text();
    assert.ok(ids(btn).length > 0, 'BaseButton.vue has no data-cf ids');
    log('served modules carry data-cf ids');

    const map = await getMap(info);
    const files = new Set(map.map((e) => e.file));
    for (const f of ['src/App.vue', 'src/components/BaseButton.vue']) {
      assert.ok([...files].some((x) => norm(x).endsWith(f)), `map has no entry for ${f}: ${[...files]}`);
    }
    log('/__codeframe/map has entries for App.vue and BaseButton.vue');
  } finally {
    await server.waitForRequestsIdle();
    await server.close();
  }
  await waitFor(() => !existsSync(runtimeFile(fixture)), 'runtime.json removal');
  log('stopping the server removes runtime.json');
}

async function checkHmr() {
  const tmpBase = join(repo, 'fixtures', '.smoke-tmp');
  rmSync(tmpBase, { recursive: true, force: true });
  const root = join(tmpBase, 'vue-vite');
  cpSync(fixture, root, { recursive: true, filter: (src) => !src.includes('.codeframe') });
  // The copy needs the plugin import to point back at the repo source.
  const cfg = join(root, 'vite.config.ts');
  writeFileSync(cfg, readFileSync(cfg, 'utf8').replace("../../packages/vite-plugin/src/index.ts", pluginPath));
  // The copy lives under the repo so `vue` resolves from the workspace node_modules; the committed fixture is untouched.
  const { server, info } = await start(root, false);
  try {
    await get(info, '/src/App.vue');
    const before = (await getMap(info)).filter((e) => norm(e.file).endsWith('src/App.vue'));
    assert.ok(before.length > 0);
    const appFile = join(root, 'src', 'App.vue');
    const original = readFileSync(appFile, 'utf8');
    writeFileSync(appFile, original.replace('<main>', '<main>\n    <p>added by smoke</p>\n    <p>and another</p>'));
    const after = await waitFor(async () => {
      const code = await (await get(info, '/src/App.vue')).text();
      if (!code.includes('added by smoke')) return null;
      return (await getMap(info)).filter((e) => norm(e.file).endsWith('src/App.vue'));
    }, 'edited App.vue to be re-transformed');
    assert.equal(after.length, before.length + 2, `expected ${before.length + 2} entries, got ${after.length}`);
    const lines = (es) => JSON.stringify(es.map((e) => e.line ?? e.loc?.line ?? e.start?.line).sort());
    assert.notEqual(lines(after), lines(before), 'line numbers did not change');
    log(`HMR: map updated after edit (${before.length} -> ${after.length} entries, no stale ones)`);
  } finally {
    await server.waitForRequestsIdle();
    await server.close();
    rmSync(tmpBase, { recursive: true, force: true });
  }
}

try {
  await checkMain();
  await checkHmr();
  console.log('smoke passed');
  process.exit(0);
} catch (err) {
  console.error(err);
  process.exit(1);
}
