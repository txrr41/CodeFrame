// Bundles the extension (CommonJS, `vscode` external) and copies the built webview into media/.
// `node esbuild.mjs --e2e` bundles the end-to-end tests into out-e2e/ instead.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const at = (...p) => resolve(here, ...p);
const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node20', sourcemap: true, logLevel: 'info' };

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
  await build({ ...common, entryPoints: [at('src/extension.ts')], outfile: at('dist/extension.js'), external: ['vscode'] });
  // The package is "type": "module"; VS Code loads the bundle with require(), so dist/ is CommonJS.
  writeFileSync(at('dist/package.json'), '{ "type": "commonjs" }\n');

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
