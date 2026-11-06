import { describe, expect, it } from 'vitest';
import { cfId, normalizeRelPath } from '../src/ids.js';

describe('cfId', () => {
  it('is deterministic and offset-sensitive', () => {
    expect(cfId('src/App.vue', 120)).toBe(cfId('src/App.vue', 120));
    expect(cfId('src/App.vue', 120)).not.toBe(cfId('src/App.vue', 121));
    expect(cfId('src/App.vue', 0)).toMatch(/^[0-9a-z]{7}$/);
  });
});

describe('normalizeRelPath', () => {
  it('normalizes windows paths', () => {
    expect(normalizeRelPath('C:\\proj', 'c:\\proj\\src\\App.vue')).toBe('src/App.vue');
    expect(normalizeRelPath('/proj', '/proj/src/App.vue')).toBe('src/App.vue');
  });
});
