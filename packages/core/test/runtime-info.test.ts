import { describe, expect, it } from 'vitest';
import { parseRuntimeInfo } from '../src/runtime-info.js';

const valid = {
  viteUrl: 'http://localhost:5173/',
  appUrl: 'http://localhost:8000',
  pid: 10,
  pluginVersion: '0.1.0',
  framework: 'laravel-inertia',
  token: 'abc',
};

describe('parseRuntimeInfo', () => {
  it('accepts valid info', () => {
    expect(parseRuntimeInfo(valid)).toEqual(valid);
  });
  it('rejects bad input', () => {
    expect(parseRuntimeInfo({ viteUrl: 5173 })).toBeNull();
    expect(parseRuntimeInfo(null)).toBeNull();
    expect(parseRuntimeInfo({ ...valid, framework: 'react' })).toBeNull();
  });
});
