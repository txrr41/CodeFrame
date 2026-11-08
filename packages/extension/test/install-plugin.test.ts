import { describe, expect, it } from 'vitest';
import { installCommand, proposeViteConfig, VITE_CONFIG_NAMES } from '../src/install-plugin.js';

const ok = (r: ReturnType<typeof proposeViteConfig>) => {
  if (!r.ok) throw new Error(`expected ok, got ${r.reason}`);
  return r.text;
};

describe('proposeViteConfig', () => {
  it('adds the import and codeframe() at the end of plugins in defineConfig', () => {
    const text = ok(proposeViteConfig("import { defineConfig } from 'vite';\nimport vue from '@vitejs/plugin-vue';\n\nexport default defineConfig({\n  plugins: [vue()],\n});\n"));
    expect(text).toMatch(/import codeframe from ['"]@codeframe\/vite-plugin['"]/);
    expect(text).toMatch(/plugins: \[vue\(\), codeframe\(\)\]/);
  });

  it('handles an exported plain object', () => {
    const text = ok(proposeViteConfig("import vue from '@vitejs/plugin-vue';\nexport default { plugins: [vue()] };\n"));
    expect(text).toMatch(/plugins: \[vue\(\), codeframe\(\)\]/);
    expect(text).toContain('@codeframe/vite-plugin');
  });

  it('uses the given plugin source', () => {
    const text = ok(proposeViteConfig("export default { plugins: [] };\n", '@acme/fork'));
    expect(text).toContain('@acme/fork');
    expect(text).not.toContain('@codeframe/vite-plugin');
  });

  it('keeps every untouched line byte-identical (CRLF and odd formatting included)', () => {
    const lines = ["import { defineConfig } from 'vite'", "import vue from '@vitejs/plugin-vue'", '', '// keep   this   comment', 'export default defineConfig({', "\tserver:   { port:5173 },", '\tplugins: [vue()],', '})', ''];
    const source = lines.join('\r\n');
    const text = ok(proposeViteConfig(source));
    const out = text.split('\r\n');
    for (const l of ["import { defineConfig } from 'vite'", "import vue from '@vitejs/plugin-vue'", '// keep   this   comment', 'export default defineConfig({', "\tserver:   { port:5173 },", '})'])
      expect(out).toContain(l);
    expect(text.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('refuses the Passe form, lazyPlugins(() => [...])', () => {
    const src = "import { defineConfig, lazyPlugins } from 'vite-plus';\nimport vue from '@vitejs/plugin-vue';\nexport default defineConfig({ plugins: lazyPlugins(() => [vue()]) });\n";
    expect(proposeViteConfig(src)).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('refuses a function config, plugins from a variable and a missing plugins key', () => {
    expect(proposeViteConfig('export default defineConfig(() => ({ plugins: [] }));')).toEqual({ ok: false, reason: 'unsupported' });
    expect(proposeViteConfig('const p = [];\nexport default { plugins: p };')).toEqual({ ok: false, reason: 'unsupported' });
    expect(proposeViteConfig('export default { server: {} };')).toEqual({ ok: false, reason: 'unsupported' });
    expect(proposeViteConfig('this is not ( valid')).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('adds only the call when the import is there without the call', () => {
    const text = ok(proposeViteConfig("import codeframe from '@codeframe/vite-plugin';\nexport default { plugins: [] };\n"));
    expect(text.match(/@codeframe\/vite-plugin/g)).toHaveLength(1);
    expect(text).toContain('plugins: [codeframe()]');
  });

  it('treats a codeframe() imported by path as already installed (no duplicate)', () => {
    const src = "import codeframe from './local-codeframe';\nexport default { plugins: [codeframe()] };\n";
    expect(proposeViteConfig(src)).toEqual({ ok: false, reason: 'alreadyInstalled' });
  });

  it('imports as codeframePlugin when a top-level codeframe binding already exists', () => {
    const text = ok(proposeViteConfig("import codeframe from './other';\nexport default { plugins: [] };\n"));
    expect(text).toContain("import codeframePlugin from '@codeframe/vite-plugin'");
    expect(text).toContain('plugins: [codeframePlugin()]');
  });

  it('patches a multi-line array with a trailing comma, keeping indentation', () => {
    const text = ok(proposeViteConfig("import vue from 'v';\nexport default {\n  plugins: [\n    vue(),\n  ],\n};\n"));
    expect(text).toContain('    vue(),\n    codeframe(),\n  ],');
  });

  it('patches an empty array under CRLF', () => {
    const text = ok(proposeViteConfig("import a from 'a';\r\nexport default { plugins: [] };\r\n"));
    expect(text).toBe("import a from 'a';\r\nimport codeframe from '@codeframe/vite-plugin';\r\nexport default { plugins: [codeframe()] };\r\n");
  });

  it('patches a config with no imports, putting the import first', () => {
    const text = ok(proposeViteConfig('export default { plugins: [] };\n'));
    expect(text).toBe("import codeframe from '@codeframe/vite-plugin';\nexport default { plugins: [codeframe()] };\n");
  });

  it('reports an existing codeframe() as already installed', () => {
    const src = "import codeframe from '@codeframe/vite-plugin';\nexport default { plugins: [codeframe()] };\n";
    expect(proposeViteConfig(src)).toEqual({ ok: false, reason: 'alreadyInstalled' });
  });
});

describe('installCommand', () => {
  const has = (...names: string[]) => (n: string) => names.includes(n);
  it('detects the package manager by lockfile', () => {
    expect(installCommand(has('pnpm-lock.yaml'), 'p')).toBe('pnpm add -D p');
    expect(installCommand(has('yarn.lock'), 'p')).toBe('yarn add -D p');
    expect(installCommand(has('bun.lockb'), 'p')).toBe('bun add -d p');
    expect(installCommand(has('bun.lock'), 'p')).toBe('bun add -d p');
    expect(installCommand(has('package-lock.json'), 'p')).toBe('npm install -D p');
    expect(installCommand(has(), 'p')).toBe('npm install -D p');
  });
  it('lists the config names in priority order', () => {
    expect(VITE_CONFIG_NAMES).toEqual(['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']);
  });
});
