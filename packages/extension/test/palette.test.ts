import { describe, expect, it } from 'vitest';
import { buildPalette } from '../src/palette.js';

describe('buildPalette', () => {
  it('lists vue files sorted, ignoring node_modules', () => {
    const r = buildPalette('/proj', ['/proj/src/b/Zed.vue', '/proj/node_modules/x/Skip.vue', '/proj/src/Alpha.vue'], null);
    expect(r).toEqual({
      components: [
        { name: 'Alpha', file: 'src/Alpha.vue' },
        { name: 'Zed', file: 'src/b/Zed.vue' },
      ],
      library: null,
    });
  });
  it('detects vuetify in devDependencies', () => {
    expect(buildPalette('/proj', [], '{"devDependencies":{"vuetify":"^3"}}').library).toBe('vuetify');
    expect(buildPalette('/proj', [], '{"dependencies":{"vuetify":"^3"}}').library).toBe('vuetify');
    expect(buildPalette('/proj', [], 'not json').library).toBeNull();
  });
});
