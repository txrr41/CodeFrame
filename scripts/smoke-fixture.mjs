// Starts the fixture's Vite dev server in-process and checks the Codeframe plugin end to end.
// Run after `npm run build` (the plugin imports the built workspace packages).
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = join(repo, 'fixtures', 'vue-vite');
const tmpBase = join(repo, 'fixtures', '.smoke-tmp');
const toSlashes = (p) => p.split(sep).join('/');
const pluginPath = toSlashes(join(repo, 'packages', 'vite-plugin', 'src', 'index.ts'));

const log = (msg) => console.log(`ok - ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (promise, ms, what) =>
  Promise.race([promise, sleep(ms).then(() => { throw new Error(`timeout (${ms} ms): ${what}`); })]);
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

/** Closes a server without ever hanging; errors are reported but do not mask the original failure. */
async function stop(server) {
  try {
    await withTimeout(server.waitForRequestsIdle(), 10000, 'requests idle');
  } catch (err) {
    console.error(String(err));
  }
  await withTimeout(server.close(), 10000, 'server close');
}

/** Starts the dev server with the config found in `root`. Closes it again if startup fails. */
async function start(root) {
  const server = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'warn',
    optimizeDeps: { noDiscovery: true },
    server: { port: 0, host: '127.0.0.1' },
  });
  try {
    await server.listen();
    const info = await waitFor(() => existsSync(runtimeFile(root)) && JSON.parse(readFileSync(runtimeFile(root), 'utf8')), 'runtime.json');
    return { server, info };
  } catch (err) {
    await stop(server).catch(() => {});
    throw err;
  }
}

const ids = (text) => [...text.matchAll(/data-cf"?[=: ]+"([^"]+)"/g)].map((m) => m[1]);
const get = (info, path, headers) => fetch(new URL(path, info.viteUrl), { headers, signal: AbortSignal.timeout(10000) });
const getMap = async (info) => {
  const res = await get(info, '/__codeframe/map', { 'x-codeframe-token': info.token });
  assert.equal(res.status, 200);
  return res.json();
};
const appEntries = async (info) => (await getMap(info)).filter((e) => toSlashes(e.file).endsWith('src/App.vue'));

async function checkMain() {
  let server;
  try {
    let info;
    ({ server, info } = await start(fixture));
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

    const files = [...new Set((await getMap(info)).map((e) => toSlashes(e.file)))];
    for (const f of ['src/App.vue', 'src/components/BaseButton.vue']) {
      assert.ok(files.some((x) => x.endsWith(f)), `map has no entry for ${f}: ${files}`);
    }
    log('/__codeframe/map has entries for App.vue and BaseButton.vue');
  } finally {
    if (server) await stop(server);
  }
  await waitFor(() => !existsSync(runtimeFile(fixture)), 'runtime.json removal');
  log('stopping the server removes runtime.json');
}

async function checkHmr() {
  let server;
  try {
    rmSync(tmpBase, { recursive: true, force: true });
    const root = join(tmpBase, 'vue-vite');
    // The copy lives under the repo so `vue` resolves from the workspace node_modules; the committed fixture is untouched.
    cpSync(fixture, root, { recursive: true, filter: (src) => !src.includes('.codeframe') });
    // The copy is one level deeper, so its plugin import must point back at the repo source.
    const cfg = join(root, 'vite.config.ts');
    const config = readFileSync(cfg, 'utf8');
    const rewritten = config.replace('../../packages/vite-plugin/src/index.ts', pluginPath);
    assert.notEqual(rewritten, config, 'plugin import in the fixture config was not rewritten');
    writeFileSync(cfg, rewritten);

    let info;
    ({ server, info } = await start(root));
    await get(info, '/src/App.vue');
    const before = await appEntries(info);
    assert.ok(before.length > 0);
    const appFile = join(root, 'src', 'App.vue');
    const original = readFileSync(appFile, 'utf8');
    const edited = original.replace('<main>', '<main>\n    <p>added by smoke</p>\n    <p>and another</p>');
    assert.notEqual(edited, original, 'template edit did not apply');
    writeFileSync(appFile, edited);
    const after = await waitFor(async () => {
      const code = await (await get(info, '/src/App.vue')).text();
      return code.includes('added by smoke') ? appEntries(info) : null;
    }, 'edited App.vue to be re-transformed');
    assert.equal(after.length, before.length + 2, `expected ${before.length + 2} entries, got ${after.length}`);
    const lines = (es) => JSON.stringify(es.map((e) => e.line).sort((a, b) => a - b));
    assert.notEqual(lines(after), lines(before), 'line numbers did not change');
    log(`HMR: map updated after edit (${before.length} -> ${after.length} entries, no stale ones)`);
  } finally {
    try {
      if (server) await stop(server);
    } finally {
      rmSync(tmpBase, { recursive: true, force: true });
    }
  }
}

// Watchdog: never let a hung request stall CI.
const watchdog = setTimeout(() => {
  console.error('smoke: watchdog expired after 120 s');
  rmSync(tmpBase, { recursive: true, force: true });
  rmSync(join(fixture, '.codeframe'), { recursive: true, force: true });
  process.exit(1);
}, 120000);

try {
  await checkMain();
  await checkHmr();
  console.log('smoke passed');
  clearTimeout(watchdog);
  process.exit(0);
} catch (err) {
  console.error(err);
  process.exit(1);
}
