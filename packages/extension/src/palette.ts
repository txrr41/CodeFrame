import { normalizeRelPath } from '@codeframe/core';

/** Component palette of the project: its `.vue` files and the UI library, if any. No `vscode`, unit tested. */
export function buildPalette(root: string, files: string[], packageJson: string | null): { components: { name: string; file: string }[]; library: 'vuetify' | null } {
  const components = files
    .map((f) => normalizeRelPath(root, f))
    .filter((file) => !/(^|\/)(node_modules|dist|\.codeframe)\//.test(file) && file.endsWith('.vue'))
    .map((file) => ({ name: file.split('/').pop()!.replace(/\.vue$/, ''), file }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { components, library: hasVuetify(packageJson) ? 'vuetify' : null };
}

function hasVuetify(packageJson: string | null): boolean {
  if (!packageJson) return false;
  try {
    const pkg = JSON.parse(packageJson) as { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> };
    return Boolean(pkg.dependencies && 'vuetify' in pkg.dependencies) || Boolean(pkg.devDependencies && 'vuetify' in pkg.devDependencies);
  } catch {
    return false;
  }
}
