import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { isLaravelProject, resolveAppUrl } from '@codeframe/adapter-laravel-inertia';
import { instrumentSfc } from '@codeframe/adapter-vue';
import type { RuntimeInfo, SourceEntry } from '@codeframe/core';
import { loadEnv, searchForWorkspaceRoot, type Plugin, type ResolvedConfig } from 'vite';
import { findIdCollisions } from './collisions.js';
import { createMiddleware } from './middleware.js';
import { removeRuntimeFile, writeRuntimeFile } from './runtime-file.js';

const VIRTUAL_ID = 'virtual:codeframe/runtime';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

/**
 * The runtime is resolved from the plugin itself, never from the user's project: with the plugin
 * linked by path or installed by pnpm, `@codeframe/runtime` is not in the project's node_modules.
 */
const RUNTIME_ENTRY = createRequire(import.meta.url).resolve('@codeframe/runtime').replaceAll('\\', '/');
const RUNTIME_DIR = dirname(RUNTIME_ENTRY);
const RUNTIME_IMPORT = `/@fs/${RUNTIME_ENTRY.replace(/^\/+/, '')}`;

const stripQuery = (id: string) => id.split('?')[0]!;
const isVueFile = (id: string) => stripQuery(id).endsWith('.vue');
const hasQuery = (id: string) => id.includes('?');
const skip = (id: string) => !isVueFile(id) || hasQuery(id) || id.replaceAll('\\', '/').includes('/node_modules/');

export default function codeframe(): Plugin[] {
  const token = randomBytes(16).toString('hex');
  const entriesByFile = new Map<string, SourceEntry[]>();
  let config: ResolvedConfig;

  const instrument: Plugin = {
    name: 'codeframe:instrument',
    enforce: 'pre',
    apply: 'serve',
    configResolved(resolved) {
      config = resolved;
    },
    transform(code, id) {
      if (skip(id)) return null;
      const result = instrumentSfc(code, stripQuery(id), config.root);
      if (!result) {
        entriesByFile.delete(stripQuery(id));
        return null;
      }
      for (const c of findIdCollisions(entriesByFile, stripQuery(id), result.entries)) {
        config.logger.warn(`[codeframe] id ${c.id} is used by ${c.a} and ${c.b}; selecting one of them may show the other's source.`);
      }
      // Replace (not append) so stale entries from earlier edits of this file disappear.
      entriesByFile.set(stripQuery(id), result.entries);
      return { code: result.code, map: result.map ?? null };
    },
    configureServer(server) {
      const getEntries = () => [...entriesByFile.values()].flat();
      server.middlewares.use(createMiddleware({ token, version: VERSION, getEntries }));

      const root = config.root;
      const cleanup = () => removeRuntimeFile(root, token);
      const onSignal = (signal: NodeJS.Signals) => () => {
        cleanup();
        // Re-raise only if nobody else handles the signal; otherwise their handlers decide the exit.
        if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
      };
      const onSigint = onSignal('SIGINT');
      const onSigterm = onSignal('SIGTERM');
      if (server.httpServer) {
        process.once('exit', cleanup);
        process.once('SIGINT', onSigint);
        process.once('SIGTERM', onSigterm);
      }

      server.httpServer?.once('listening', () => {
        const local = server.resolvedUrls?.local[0];
        if (!local) return;
        // Origin only (no trailing slash, no base path): the endpoints are served at the root.
        const viteUrl = new URL(local).origin;
        const laravel = isLaravelProject(root);
        const appUrl = (laravel && resolveAppUrl(loadEnv(config.mode, root, 'APP_'))) || viteUrl;
        const info: RuntimeInfo = {
          viteUrl,
          appUrl,
          pid: process.pid,
          pluginVersion: VERSION,
          framework: laravel ? 'laravel-inertia' : 'vue-vite',
          token,
        };
        try {
          writeRuntimeFile(root, info);
        } catch (err) {
          config.logger.warn(`[codeframe] could not write .codeframe/runtime.json: ${String(err)}`);
        }
      });

      server.httpServer?.once('close', () => {
        cleanup();
        process.off('exit', cleanup);
        process.off('SIGINT', onSigint);
        process.off('SIGTERM', onSigterm);
      });
    },
  };

  const runtime: Plugin = {
    name: 'codeframe:runtime',
    enforce: 'post',
    apply: 'serve',
    config(user) {
      // Lets the dev server serve the runtime from the plugin's folder. Giving `allow` turns off
      // Vite's workspace detection, so the workspace root goes back in unless the user set `allow`.
      const root = resolve(user.root ?? process.cwd());
      const allow = user.server?.fs?.allow ? [RUNTIME_DIR] : [searchForWorkspaceRoot(root), RUNTIME_DIR];
      return { server: { fs: { allow } } };
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      return `import { startRuntime } from ${JSON.stringify(RUNTIME_IMPORT)};\nstartRuntime({ token: ${JSON.stringify(token)}, version: ${JSON.stringify(VERSION)} });\n`;
    },
    transform(code, id, options) {
      // SSR renders on the server: the runtime only makes sense in the browser.
      if (skip(id) || options?.ssr) return null;
      // Appended (imports are hoisted) so line numbers of the user's code stay the same.
      return { code: `${code}\nimport '${VIRTUAL_ID}';\n`, map: null };
    },
  };

  return [instrument, runtime];
}
