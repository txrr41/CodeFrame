import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { isLaravelProject, resolveAppUrl } from '../src/index.js';

const fixtureDir = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe('detect', () => {
  it('detects a laravel project', () => {
    expect(isLaravelProject(fixtureDir('laravel'))).toBe(true);
    expect(isLaravelProject(fixtureDir('vue-vite'))).toBe(false);
  });
  it('resolves the app url', () => {
    expect(resolveAppUrl({ APP_URL: 'http://localhost:8000/' })).toBe('http://localhost:8000');
    expect(resolveAppUrl({ APP_URL: '' })).toBeNull();
    expect(resolveAppUrl({})).toBeNull();
  });
});
