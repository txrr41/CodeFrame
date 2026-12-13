import { normalizeRelPath } from '@codeframe/core';
import { isSafeVuePath } from './helpers.js';

const WINDOWS_PATH = /^([a-zA-Z]:|\\\\|\/\/)/;
const JS_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Whether `file` (absolute) is inside `root`; case-insensitive for Windows paths. */
function insideRoot(root: string, file: string): boolean {
  let r = root.replace(/\\/g, '/').replace(/\/+$/, '');
  let f = file.replace(/\\/g, '/');
  if (WINDOWS_PATH.test(root) || WINDOWS_PATH.test(file)) {
    r = r.toLowerCase();
    f = f.toLowerCase();
  }
  return f.startsWith(r + '/');
}

const pascal = (s: string) =>
  s
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

/** The name the component is imported as: PascalCase of the file name, of its folder for `index.vue`. */
function componentName(file: string): string {
  const parts = file.split('/');
  const base = parts[parts.length - 1].replace(/\.vue$/, '');
  return pascal(base === 'index' && parts.length > 1 ? parts[parts.length - 2] : base);
}

/**
 * Component palette of the project: its `.vue` files inside the root and the UI library, if any. Each name is a
 * JS identifier (it becomes an `import`); files that cannot be imported by a valid name and path are left out.
 * No `vscode`, unit tested.
 */
export function buildPalette(root: string, files: string[], packageJson: string | null): { components: { name: string; file: string }[]; library: 'vuetify' | null } {
  const components = files
    .filter((f) => insideRoot(root, f))
    .map((f) => normalizeRelPath(root, f))
    .filter((file) => !/(^|\/)(node_modules|dist|\.codeframe)\//.test(file) && isSafeVuePath(file))
    .map((file) => ({ name: componentName(file), file }))
    .filter((c) => JS_IDENTIFIER.test(c.name))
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
