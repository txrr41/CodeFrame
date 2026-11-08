export type StyleStrategy = 'vuetify' | 'tailwind' | 'scoped' | 'inline';
export type StyleContext = { strategy: StyleStrategy; bem: boolean };

const STRATEGIES: readonly StyleStrategy[] = ['vuetify', 'tailwind', 'scoped', 'inline'];

function parseJson(text: string | null): Record<string, unknown> | null {
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function hasDependency(pkg: Record<string, unknown> | null, name: string): boolean {
  if (!pkg) return false;
  return ['dependencies', 'devDependencies', 'peerDependencies'].some((k) => {
    const deps = pkg[k];
    return !!deps && typeof deps === 'object' && Object.prototype.hasOwnProperty.call(deps, name);
  });
}

/** `codeframe.config.json` (`styleStrategy`) wins; otherwise vuetify, then tailwind, then scoped. `inline` is only ever chosen by the config. */
export function detectStrategy(files: { packageJson: string | null; config: string | null }): StyleStrategy {
  const configured = parseJson(files.config)?.styleStrategy;
  const pkg = parseJson(files.packageJson);
  return STRATEGIES.includes(configured as StyleStrategy)
    ? (configured as StyleStrategy)
    : hasDependency(pkg, 'vuetify')
      ? 'vuetify'
      : hasDependency(pkg, 'tailwindcss')
        ? 'tailwind'
        : 'scoped';
}

/** The template has a class with `__` (BEM). Computed per file. */
export function detectBem(sampleTemplate: string | null): boolean {
  return sampleTemplate !== null && /(?:^|[\s<])class\s*=\s*(["'])[^"']*[\w-]__[\w-][^"']*\1/.test(sampleTemplate);
}

/** Strategy of the project and `bem` of the sample template. */
export function detectStyleContext(files: { packageJson: string | null; config: string | null }, sampleTemplate: string | null): StyleContext {
  return { strategy: detectStrategy(files), bem: detectBem(sampleTemplate) };
}
