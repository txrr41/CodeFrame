import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // `vscode` exists only inside the extension host; unit tests get a small stub instead.
  resolve: { alias: { vscode: fileURLToPath(new URL('./test/vscode-stub.ts', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'] },
});
