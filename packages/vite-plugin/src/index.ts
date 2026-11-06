import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isLaravelProject, resolveAppUrl } from '@codeframe/adapter-laravel-inertia';
import { instrumentSfc } from '@codeframe/adapter-vue';
import type { RuntimeInfo, SourceEntry } from '@codeframe/core';
import { loadEnv, type Plugin, type ResolvedConfig } from 'vite';
import { createMiddleware } from './middleware.js';
import { removeRuntimeFile, writeRuntimeFile } from './runtime-file.js';

const VIRTUAL_ID = 'virtual:codeframe/runtime';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

const stripQuery = (id: string) => id.split('?')[0]!;
const isVueFile = (id: string) => stripQuery(id).endsWith('.vue');
const hasQuery = (id: string) => id.includes('?');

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
      if (!isVueFile(id) || hasQuery(id)) return null;
      const result = instrumentSfc(code, stripQuery(id), config.root);
      if (!result) return null;
      // Replace (not append) so stale entries from earlier edits of this file disappear.
      entriesByFile.set(stripQuery(id), result.entries);
      return { code: result.code, map: null };
    },
    configureServer(server) {
      const getEntries = () => [...entriesByFile.values()].flat();
      server.middlewares.use(createMiddleware({ token, version: VERSION, getEntries }));

      const root = config.root;
      const cleanup = () => removeRuntimeFile(root, token);
      const onSignal = (signal: NodeJS.Signals) => () => {
        cleanup();
        // Our once-listener is gone, so re-raising keeps the signal's default exit behavior.
        process.kill(process.pid, signal);
      };
      const onSigint = onSignal('SIGINT');
      const onSigterm = onSignal('SIGTERM');
      process.once('exit', cleanup);
      process.once('SIGINT', onSigint);
      process.once('SIGTERM', onSigterm);

      server.httpServer?.once('listening', () => {
        const viteUrl = server.resolvedUrls?.local[0];
        if (!viteUrl) return;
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
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      return `import { startRuntime } from '@codeframe/runtime';\nstartRuntime({ token: ${JSON.stringify(token)}, version: ${JSON.stringify(VERSION)} });\n`;
    },
    transform(code, id) {
      if (!isVueFile(id) || hasQuery(id)) return null;
      return { code: `import '${VIRTUAL_ID}';\n${code}`, map: null };
    },
  };

  return [instrument, runtime];
}
