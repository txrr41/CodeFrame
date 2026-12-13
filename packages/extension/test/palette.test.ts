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
  it('names components in PascalCase, index.vue after its folder', () => {
    const r = buildPalette('/proj', ['/proj/src/my-card.vue', '/proj/src/components/card/index.vue', '/proj/index.vue', '/proj/src/Foo.client.vue', '/proj/src/_base.vue'], null);
    expect(r.components).toEqual([
      { name: 'Base', file: 'src/_base.vue' },
      { name: 'Card', file: 'src/components/card/index.vue' },
      { name: 'FooClient', file: 'src/Foo.client.vue' },
      { name: 'Index', file: 'index.vue' },
      { name: 'MyCard', file: 'src/my-card.vue' },
    ]);
  });
  it('drops what cannot be imported by a valid name and path', () => {
    const r = buildPalette('/proj', ['/proj/src/pages/[id].vue', '/proj/src/1col.vue', '/proj/src/-.vue', '/proj/src/my file.vue'], null);
    expect(r.components).toEqual([]);
  });
  it('drops files outside the root (multi-root workspaces)', () => {
    expect(buildPalette('/proj', ['/other/src/Card.vue', '/project2/A.vue', '/proj/B.vue'], null).components).toEqual([{ name: 'B', file: 'B.vue' }]);
    expect(buildPalette('C:\\proj', ['c:\\proj\\src\\A.vue', 'C:\\other\\B.vue'], null).components).toEqual([{ name: 'A', file: 'src/A.vue' }]);
  });
  it('detects vuetify in devDependencies', () => {
    expect(buildPalette('/proj', [], '{"devDependencies":{"vuetify":"^3"}}').library).toBe('vuetify');
    expect(buildPalette('/proj', [], '{"dependencies":{"vuetify":"^3"}}').library).toBe('vuetify');
    expect(buildPalette('/proj', [], 'not json').library).toBeNull();
  });
});
