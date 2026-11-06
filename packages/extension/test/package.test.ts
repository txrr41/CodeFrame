import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const here = (p: string) => new URL(p, import.meta.url);
const pkg = JSON.parse(readFileSync(here('../package.json'), 'utf8')) as {
  main: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe('extension packaging', () => {
  it('loads a CommonJS bundle by its extension', () => {
    expect(pkg.main).toBe('./dist/extension.cjs');
    expect(readFileSync(here('../esbuild.mjs'), 'utf8')).not.toContain('package.json');
  });

  it('bundles the workspace packages, so they are dev dependencies only', () => {
    expect(Object.keys(pkg.dependencies ?? {}).filter((d) => d.startsWith('@codeframe/'))).toEqual([]);
    expect(pkg.devDependencies).toHaveProperty('@codeframe/core');
    expect(pkg.devDependencies).toHaveProperty('@codeframe/adapter-laravel-inertia');
  });

  it('keeps sources, tests and build leftovers out of the .vsix', () => {
    expect(existsSync(here('../.vscodeignore'))).toBe(true);
    const lines = readFileSync(here('../.vscodeignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
    for (const p of ['src/**', 'test/**', 'test-e2e/**', 'out/**', 'out-e2e/**', '.vscode-test/**', 'node_modules/**', '**/*.map', 'tsconfig.json', 'vitest.config.ts', 'esbuild.mjs'])
      expect(lines).toContain(p);
  });
});
