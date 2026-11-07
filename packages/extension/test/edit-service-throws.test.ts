import { describe, expect, it, vi } from 'vitest';
import type { SourceEntry } from '@codeframe/core';

// The engine may throw on a source it did not expect (non-null assertions, MagicString ranges).
vi.mock('@codeframe/edit-engine', () => ({
  applyEdit: () => {
    throw new Error('boom');
  },
  describeNode: () => {
    throw new Error('boom');
  },
}));

const { EditService } = await import('../src/edit-service.js');

const entry: SourceEntry = { id: 'x', file: 'src/A.vue', line: 2, column: 3, tag: 'h1', kind: 'element', inFor: false, inIf: false, inSlot: false };

function setup() {
  const writeFile = vi.fn(async (_p: string, t: string) => t);
  const svc = new EditService({
    root: '/proj',
    entry: () => entry,
    refreshMap: async () => undefined,
    readFile: async () => '<template>\n  <h1>Oi</h1>\n</template>\n',
    writeFile,
    isDirty: () => false,
    styleContext: () => ({ strategy: 'scoped', bem: false }),
    l10n: { t: (m: string) => m },
  });
  return { svc, writeFile };
}

describe('EditService when the engine throws', () => {
  it('edit fails as unsupported with the error, writing nothing', async () => {
    const { svc, writeFile } = setup();
    expect(await svc.edit({ kind: 'setText', id: 'x', text: 'a' })).toEqual({ ok: false, reason: 'unsupported', detail: 'Error: boom' });
    expect(writeFile).not.toHaveBeenCalled();
    expect(svc.historyState().canUndo).toBe(false);
  });
  it('describe answers null', async () => {
    expect(await setup().svc.describe('x')).toBeNull();
  });
  it('a later edit still runs (the queue is not stuck)', async () => {
    const { svc } = setup();
    await svc.edit({ kind: 'setText', id: 'x', text: 'a' });
    expect(await svc.edit({ kind: 'setText', id: 'x', text: 'b' })).toMatchObject({ ok: false, reason: 'unsupported' });
  });
});
