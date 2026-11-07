// Starts the fixture's Vite dev server in-process and checks the Codeframe plugin end to end.
// Run after `npm run build` (the plugin imports the built workspace packages).
//
// 1. checkMain:    the fixture in the repo; the extension's REAL probe() and fetchMap() against it.
// 2. checkHmr:     a copy of the fixture; the map follows template edits.
// 3. checkOutside: a copy of the fixture in the OS temp dir (outside the repo) with the plugin
//                  installed by path, as a user would; real probe/map, then the page is loaded in
//                  headless Chrome/Edge inside an iframe to check the runtime starts and sends ids.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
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
const rmDir = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

/** Synchronous cleanups the watchdog can still run when everything else hangs. */
const pendingCleanups = new Set();
const onCleanup = (fn) => {
  pendingCleanups.add(fn);
  return () => {
    pendingCleanups.delete(fn);
    fn();
  };
};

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
async function start(root, extra = {}) {
  const server = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'warn',
    optimizeDeps: { noDiscovery: true },
    server: { port: 0, host: '127.0.0.1' },
    ...extra,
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

/** The extension's real client code (packages/extension/src/runtime-service.ts), bundled for Node. */
async function loadExtensionClient(dir) {
  const outfile = join(dir, 'runtime-service.mjs');
  await build({
    entryPoints: [join(repo, 'packages', 'extension', 'src', 'runtime-service.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    logLevel: 'error',
  });
  return import(pathToFileURL(outfile).href);
}

/** probe() and fetchMap() exactly as the extension calls them (real fetch, real file reads). */
async function probeLikeTheExtension(client, root) {
  const deps = { readFile: async (p) => readFileSync(p, 'utf8'), isPidAlive: () => true, fetch };
  const p = await client.probe(root, deps);
  assert.ok(p.runtime, 'probe found no runtime.json');
  assert.equal(p.vitePing.ok, true, `probe: ping failed for viteUrl ${p.runtime.viteUrl}`);
  assert.equal(p.app.ok, true, 'probe: app unreachable');
  assert.equal(p.app.frameBlocked, false, 'probe: app blocks framing');
  const map = await client.fetchMap(p.runtime, fetch);
  assert.ok(Array.isArray(map), 'fetchMap did not return a list');
  return { probe: p, map };
}

const ids = (text) => [...text.matchAll(/data-cf"?[=: ]+"([^"]+)"/g)].map((m) => m[1]);
const get = (info, path, headers) => fetch(new URL(path, info.viteUrl), { headers, signal: AbortSignal.timeout(10000) });
const getMap = async (info) => {
  const res = await get(info, '/__codeframe/map', { 'x-codeframe-token': info.token });
  assert.equal(res.status, 200);
  return res.json();
};
const appEntries = async (info) => (await getMap(info)).filter((e) => toSlashes(e.file).endsWith('src/App.vue'));

async function checkMain(client) {
  let server;
  try {
    let info;
    ({ server, info } = await start(fixture));
    assert.equal(info.framework, 'vue-vite');
    assert.ok(info.token && info.viteUrl);
    assert.ok(!info.viteUrl.endsWith('/'), `viteUrl must be an origin, got ${info.viteUrl}`);
    log('runtime.json written with framework vue-vite and an origin-only viteUrl');

    assert.equal((await get(info, '/__codeframe/map')).status, 403);
    log('/__codeframe/map rejects a missing token');

    const page = await (await get(info, '/')).text();
    assert.ok(page.includes('/src/main.ts'));
    const app = await (await get(info, '/src/App.vue')).text();
    assert.ok(ids(app).length > 0, 'App.vue has no data-cf ids');
    assert.match(app, /data-cf-u-[0-9a-z]+/, 'App.vue has no data-cf-u-<id> on the component use');
    const btn = await (await get(info, '/src/components/BaseButton.vue')).text();
    assert.ok(ids(btn).length > 0, 'BaseButton.vue has no data-cf ids');
    log('served modules carry data-cf ids (elements) and data-cf-u-<id> (component uses)');

    const { probe, map } = await probeLikeTheExtension(client, fixture);
    assert.equal(probe.vitePing.version, info.pluginVersion);
    const files = [...new Set(map.map((e) => toSlashes(e.file)))];
    for (const f of ['src/App.vue', 'src/components/BaseButton.vue']) {
      assert.ok(files.some((x) => x.endsWith(f)), `map has no entry for ${f}: ${files}`);
    }
    log("the extension's real probe() sees the server running and fetchMap() has App.vue and BaseButton.vue");
  } finally {
    if (server) await stop(server);
  }
  await waitFor(() => !existsSync(runtimeFile(fixture)), 'runtime.json removal');
  log('stopping the server removes runtime.json');
}

async function checkHmr() {
  let server;
  try {
    rmDir(tmpBase);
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
      rmDir(tmpBase);
    }
  }
}

function npm(args, cwd) {
  // Under `npm run`, npm_execpath is npm's own CLI script: run it with this Node, no shell needed.
  const cli = process.env.npm_execpath;
  const [cmd, argv, shell] = cli && /\.c?js$/.test(cli) ? [process.execPath, [cli, ...args], false] : ['npm', args, process.platform === 'win32'];
  return new Promise((resolvePromise, reject) => {
    execFile(cmd, argv, { cwd, timeout: 120000, windowsHide: true, shell }, (err, stdout, stderr) =>
      err ? reject(new Error(`npm ${args.join(' ')} failed: ${err.message}\n${stdout}\n${stderr}`)) : resolvePromise(stdout),
    );
  });
}

/** A copy of the fixture as a standalone user project in the OS temp dir. */
async function makeOutsideProject(root) {
  cpSync(join(fixture, 'src'), join(root, 'src'), { recursive: true });
  cpSync(join(fixture, 'index.html'), join(root, 'index.html'));
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'codeframe-smoke-outside', private: true, type: 'module', scripts: { dev: 'vite' } }, null, 2)}\n`);
  writeFileSync(
    join(root, 'vite.config.ts'),
    "import vue from '@vitejs/plugin-vue';\nimport { defineConfig } from 'vite';\nimport codeframe from '@codeframe/vite-plugin';\n\nexport default defineConfig({ plugins: [vue(), codeframe()] });\n",
  );
  // The plugin by path, as dev-setup.md says. vue/vite/@vitejs/plugin-vue also come by path from
  // the repo's node_modules so this works offline; none of them brings @codeframe/runtime along.
  const nm = (p) => join(repo, 'node_modules', p);
  await npm(['install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', join(repo, 'packages', 'vite-plugin'), nm('vue'), nm('vite'), nm('@vitejs/plugin-vue')], root);
  assert.ok(existsSync(join(root, 'node_modules', '@codeframe', 'vite-plugin')), 'plugin was not installed');
  assert.ok(!existsSync(join(root, 'node_modules', '@codeframe', 'runtime')), 'the runtime must not be in the project for this check');
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

/** Minimal Chrome DevTools Protocol client over the page's WebSocket. */
async function openPage(browserPath, url, profile) {
  const child = spawn(
    browserPath,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox', 'about:blank'],
    { stdio: 'ignore', windowsHide: true },
  );
  const exited = new Promise((r) => child.once('exit', r));
  /** Kills the browser and waits (bounded) for it to exit, so its profile folder can be removed. */
  const kill = async () => {
    try {
      child.kill('SIGKILL');
    } catch {
      // already gone
    }
    await Promise.race([exited, sleep(5000)]);
  };
  try {
    const portFile = join(profile, 'DevToolsActivePort');
    const port = await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0].trim(), 'browser DevTools port', 20000);
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT', signal: AbortSignal.timeout(10000) })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => {
      ws.onopen = ok;
      ws.onerror = () => fail(new Error('DevTools WebSocket failed'));
    });
    let seq = 0;
    const waiting = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && waiting.has(msg.id)) {
        waiting.get(msg.id)(msg);
        waiting.delete(msg.id);
      }
    };
    const evaluate = (expression) =>
      withTimeout(
        new Promise((ok) => {
          const id = ++seq;
          waiting.set(id, ok);
          ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
        }),
        10000,
        'Runtime.evaluate',
      ).then((r) => r.result?.result?.value);
    return {
      evaluate,
      kill: () => {
        try {
          child.kill('SIGKILL');
        } catch {
          // already gone
        }
      },
      close: async () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        await kill();
      },
    };
  } catch (err) {
    await kill();
    throw err;
  }
}

/** A page on another origin that frames the app and does the handshake, like the webview does. */
function startHostPage(appUrl, token) {
  const html = `<!doctype html><html><body>
<iframe id="f" src="${appUrl}/" style="width:1200px;height:800px"></iframe>
<script>
  window.cf = { ready: false, tree: null };
  const frame = document.getElementById('f');
  const origin = ${JSON.stringify(new URL(appUrl).origin)};
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    if (e.data && e.data.type === 'cf:ready') window.cf.ready = true;
    if (e.data && e.data.type === 'cf:tree') window.cf.tree = e.data.tree;
  });
  // Keep saying hello until the runtime answers (the page may still be loading).
  const timer = setInterval(() => {
    if (window.cf.ready) return clearInterval(timer);
    frame.contentWindow.postMessage({ type: 'cf:hello', token: ${JSON.stringify(token)} }, origin);
  }, 200);
</script></body></html>`;
  const server = createHttpServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(html);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(() => r())) })));
}

const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children)]);

async function checkBrowser(info, map) {
  const browser = findBrowser();
  if (!browser) {
    console.log('skip - no Chrome/Edge found (set CHROME_PATH); runtime load in a browser not checked');
    return;
  }
  if (typeof WebSocket === 'undefined') {
    console.log(`skip - Node ${process.version} has no global WebSocket; runtime load in a browser not checked`);
    return;
  }
  const profile = mkdtempSync(join(tmpdir(), 'cf-smoke-browser-'));
  const host = await startHostPage(info.appUrl, info.token);
  let page;
  /** The browser may keep its profile locked for a moment after exiting: removal is best effort. */
  const removeProfile = () => {
    try {
      rmDir(profile);
    } catch (err) {
      console.warn(`warning - could not remove the browser profile ${profile}: ${err.code ?? err}`);
    }
  };
  const done = onCleanup(() => {
    page?.kill();
    removeProfile();
  });
  try {
    page = await openPage(browser, host.url, profile);
    const state = await waitFor(async () => {
      const s = JSON.parse((await page.evaluate('JSON.stringify(window.cf ?? null)')) ?? 'null');
      return s?.ready && s.tree?.length ? s : null;
    }, 'cf:ready and cf:tree from the runtime in the browser', 30000);
    const nodes = flatten(state.tree);
    const known = new Map(map.map((e) => [e.id, e]));
    const button = nodes.find((n) => n.ownId && known.get(n.ownId)?.tag === 'button');
    assert.ok(button, `no node for the <button> of BaseButton.vue: ${JSON.stringify(state.tree)}`);
    assert.ok(toSlashes(known.get(button.ownId).file).endsWith('src/components/BaseButton.vue'), 'the button maps to the wrong file');
    assert.equal(button.useIds.length, 1, `expected one use site on the button: ${JSON.stringify(button)}`);
    const use = known.get(button.useIds[0]);
    assert.ok(use && use.tag === 'BaseButton' && toSlashes(use.file).endsWith('src/App.vue'), `the use site is not <BaseButton> in App.vue: ${JSON.stringify(use)}`);
    log(`browser (${browser.split(/[\\/]/).pop()}): the runtime started in the iframe; the button has its own id (BaseButton.vue) and its use site (App.vue)`);
  } finally {
    await host.close();
    await page?.close();
    done();
  }
}

async function checkOutside(client) {
  const root = mkdtempSync(join(tmpdir(), 'cf-smoke-outside-'));
  let server;
  const done = onCleanup(() => rmDir(root));
  try {
    await makeOutsideProject(root);
    log(`plugin installed by path in a project outside the repo (${root})`);
    let info;
    // vue is linked from the repo here, so pre-bundle it into the project instead of serving it via /@fs/.
    ({ server, info } = await start(root, { optimizeDeps: { include: ['vue'] } }));

    const virtual = await (await get(info, '/@id/__x00__virtual:codeframe/runtime')).text();
    const runtimeUrl = /from\s+"([^"]+)"/.exec(virtual)?.[1];
    assert.ok(runtimeUrl, `virtual runtime module has no import: ${virtual.slice(0, 300)}`);
    const runtimeRes = await get(info, runtimeUrl);
    assert.equal(runtimeRes.status, 200, `runtime module ${runtimeUrl} is not served (${runtimeRes.status})`);
    assert.match(await runtimeRes.text(), /function startRuntime/);
    log('the injected runtime resolves and is served without @codeframe/runtime in the project');

    const { probe, map } = await probeLikeTheExtension(client, root);
    assert.equal(probe.vitePing.version, info.pluginVersion);
    await get(info, '/src/App.vue');
    await get(info, '/src/components/BaseButton.vue');
    const mapAfter = await client.fetchMap(probe.runtime, fetch);
    assert.ok(mapAfter.length >= map.length && mapAfter.some((e) => toSlashes(e.file).endsWith('src/App.vue')), 'map has no App.vue entries');
    log("outside the repo: the extension's real probe() and fetchMap() work");

    await checkBrowser(info, mapAfter);
  } finally {
    try {
      if (server) await stop(server);
    } finally {
      done();
    }
  }
}

// Watchdog: never let a hung request, install or browser stall CI.
const watchdog = setTimeout(() => {
  console.error('smoke: watchdog expired after 240 s');
  for (const fn of pendingCleanups) {
    try {
      fn();
    } catch {
      // best effort
    }
  }
  rmDir(tmpBase);
  rmDir(join(fixture, '.codeframe'));
  process.exit(1);
}, 240000);

const clientDir = mkdtempSync(join(tmpdir(), 'cf-smoke-client-'));
try {
  const client = await loadExtensionClient(clientDir);
  await checkMain(client);
  await checkHmr();
  await checkOutside(client);
  console.log('smoke passed');
  clearTimeout(watchdog);
  rmDir(clientDir);
  process.exit(0);
} catch (err) {
  console.error(err);
  rmDir(clientDir);
  process.exit(1);
}
