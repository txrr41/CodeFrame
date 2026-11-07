// Bundles the extension to dist/extension.cjs (CommonJS, `vscode` external) and copies the built webview into media/.
// `node esbuild.mjs --e2e` bundles the end-to-end tests into out-e2e/ instead.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const at = (...p) => resolve(here, ...p);
// @vue/compiler-sfc (via @codeframe/edit-engine) embeds @vue/consolidate, which require()s ~40 optional
// template engines (pug, ejs, handlebars...) only when a template uses `lang`. Codeframe only calls `parse`,
// so whatever of those is not installed stays an external require that never runs.
const optionalSfcEngines = {
  name: 'vue-sfc-optional-engines',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, async (args) => {
      if (args.pluginData?.inner || !/[\\/]@vue[\\/]compiler-sfc[\\/]/.test(args.importer)) return undefined;
      const r = await b.resolve(args.path, { kind: args.kind, importer: args.importer, resolveDir: args.resolveDir, pluginData: { inner: true } });
      return r.errors.length > 0 ? { path: args.path, external: true } : { path: r.path, external: r.external, namespace: r.namespace, sideEffects: r.sideEffects };
    });
  },
};
const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node20', sourcemap: true, logLevel: 'info', plugins: [optionalSfcEngines] };

if (process.argv.includes('--e2e')) {
  rmSync(at('out-e2e'), { recursive: true, force: true });
  await build({
    ...common,
    entryPoints: { index: at('test-e2e/index.ts'), 'activation.test': at('test-e2e/activation.test.ts') },
    outdir: at('out-e2e'),
    outExtension: { '.js': '.cjs' },
    external: ['vscode', 'mocha'],
  });
} else {
  // The package is "type": "module" and VS Code require()s the bundle, so it gets the .cjs extension.
  rmSync(at('dist'), { recursive: true, force: true });
  await build({ ...common, entryPoints: [at('src/extension.ts')], outfile: at('dist/extension.cjs'), external: ['vscode'] });

  const webview = at('../webview/dist');
  if (!existsSync(resolve(webview, 'index.html'))) {
    console.error('packages/webview/dist is missing: run `npm run build -w @codeframe/webview` first.');
    process.exit(1);
  }
  rmSync(at('media'), { recursive: true, force: true });
  mkdirSync(at('media'), { recursive: true });
  cpSync(webview, at('media'), { recursive: true });
  console.log('copied packages/webview/dist -> packages/extension/media');
}
