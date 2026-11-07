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

/**
 * `codeframe.config.json` (`styleStrategy`) wins; otherwise vuetify, then tailwind, then scoped.
 * `inline` is only ever chosen by the config. `bem`: the sample template has a class with `__`.
 */
export function detectStyleContext(files: { packageJson: string | null; config: string | null }, sampleTemplate: string | null): StyleContext {
  const configured = parseJson(files.config)?.styleStrategy;
  const pkg = parseJson(files.packageJson);
  const strategy: StyleStrategy = STRATEGIES.includes(configured as StyleStrategy)
    ? (configured as StyleStrategy)
    : hasDependency(pkg, 'vuetify')
      ? 'vuetify'
      : hasDependency(pkg, 'tailwindcss')
        ? 'tailwind'
        : 'scoped';
  const bem = sampleTemplate !== null && /(?:^|[\s<])class\s*=\s*(["'])[^"']*[\w-]__[\w-][^"']*\1/.test(sampleTemplate);
  return { strategy, bem };
}
