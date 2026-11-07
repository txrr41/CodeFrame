import { describe, expect, it } from 'vitest';
import { detectStyleContext } from '../src/index.js';

const pkg = (deps: Record<string, string>, dev: Record<string, string> = {}) => JSON.stringify({ dependencies: deps, devDependencies: dev });

describe('detectStyleContext', () => {
  it('config wins', () => {
    expect(detectStyleContext({ packageJson: pkg({ vuetify: '^3' }), config: '{"styleStrategy":"inline"}' }, null)).toEqual({ strategy: 'inline', bem: false });
    expect(detectStyleContext({ packageJson: pkg({ vuetify: '^3' }), config: '{"styleStrategy":"scoped"}' }, null).strategy).toBe('scoped');
  });
  it('ignores invalid config values', () =>
    expect(detectStyleContext({ packageJson: pkg({ vuetify: '^3' }), config: '{"styleStrategy":"css"}' }, null).strategy).toBe('vuetify'));
  it('vuetify > tailwind > scoped', () => {
    expect(detectStyleContext({ packageJson: pkg({ vuetify: '^3' }, { tailwindcss: '^4' }), config: null }, null).strategy).toBe('vuetify');
    expect(detectStyleContext({ packageJson: pkg({}, { tailwindcss: '^4' }), config: null }, null).strategy).toBe('tailwind');
    expect(detectStyleContext({ packageJson: pkg({ vue: '^3' }), config: null }, null).strategy).toBe('scoped');
    expect(detectStyleContext({ packageJson: null, config: null }, null).strategy).toBe('scoped');
    expect(detectStyleContext({ packageJson: '{oops', config: '{oops' }, null).strategy).toBe('scoped');
  });
  it('never picks inline automatically', () =>
    expect(detectStyleContext({ packageJson: pkg({}), config: null }, '<div style="color: red"></div>').strategy).toBe('scoped'));
  it('detects bem', () => {
    const files = { packageJson: null, config: null };
    expect(detectStyleContext(files, '<div class="card"><h1 class="card__title">a</h1></div>').bem).toBe(true);
    expect(detectStyleContext(files, '<div class="card"><h1 class="title">a</h1></div>').bem).toBe(false);
    expect(detectStyleContext(files, null).bem).toBe(false);
  });
});
