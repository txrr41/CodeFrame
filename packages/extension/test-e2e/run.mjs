// Downloads VS Code (cached in .vscode-test/) and runs the e2e suite with the fixture workspace.
import { runTests } from '@vscode/test-electron';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

try {
  await runTests({
    version: process.env.CODEFRAME_VSCODE_VERSION ?? '1.95.3',
    extensionDevelopmentPath: resolve(here, '..'),
    extensionTestsPath: resolve(here, '../out-e2e/index.cjs'),
    launchArgs: [resolve(here, '../../../fixtures/vue-vite'), '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes'],
  });
} catch (err) {
  console.error('e2e failed:', err);
  process.exit(1);
}
