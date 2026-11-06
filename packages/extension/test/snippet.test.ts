import { describe, expect, it, vi } from 'vitest';
import type { SourceEntry } from '@codeframe/core';
import { snippetReply } from '../src/snippet.js';

const entry: SourceEntry = { id: 'aaaaaaa', file: 'src/App.vue', line: 5, column: 3, tag: 'button', kind: 'element', inFor: false, inIf: false, inSlot: false };
const text = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9'].join('\n');

function deps(over: Partial<Parameters<typeof snippetReply>[1]> = {}) {
  return {
    root: '/work/app',
    find: vi.fn((id: string) => (id === entry.id ? entry : undefined)),
    refresh: vi.fn(async () => undefined),
    readText: vi.fn(async (_path: string) => text),
    ...over,
  };
}

describe('snippetReply', () => {
  it('replies with the snippet around the line', async () => {
    const d = deps();
    expect(await snippetReply('aaaaaaa', d)).toEqual({ type: 'snippet', id: 'aaaaaaa', file: 'src/App.vue', line: 5, startLine: 2, text: 'l2\nl3\nl4\nl5\nl6\nl7\nl8' });
    expect(d.readText).toHaveBeenCalledWith('/work/app/src/App.vue');
    expect(d.refresh).not.toHaveBeenCalled();
  });

  it('refreshes the map once for an unknown id, then replies', async () => {
    let known = false;
    const d = deps({ find: vi.fn((id: string) => (known && id === entry.id ? entry : undefined)), refresh: vi.fn(async () => void (known = true)) });
    expect(await snippetReply('aaaaaaa', d)).toMatchObject({ type: 'snippet', id: 'aaaaaaa' });
    expect(d.refresh).toHaveBeenCalledTimes(1);
  });

  it('replies snippetError when the id is still unknown (even if the refresh fails)', async () => {
    const d = deps({ refresh: vi.fn(async () => Promise.reject(new Error('vite down'))) });
    expect(await snippetReply('zzzzzzz', d)).toEqual({ type: 'snippetError', id: 'zzzzzzz' });
  });

  it('replies snippetError when the file is outside the project', async () => {
    const d = deps({ find: () => ({ ...entry, file: '../../etc/passwd' }) });
    expect(await snippetReply('aaaaaaa', d)).toEqual({ type: 'snippetError', id: 'aaaaaaa' });
    expect(d.readText).not.toHaveBeenCalled();
  });

  it('replies snippetError when the file cannot be read', async () => {
    const d = deps({ readText: vi.fn(async () => Promise.reject(new Error('ENOENT'))) });
    expect(await snippetReply('aaaaaaa', d)).toEqual({ type: 'snippetError', id: 'aaaaaaa' });
  });
});
