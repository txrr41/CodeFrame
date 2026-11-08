// Final review fix wave (extension side): unchanged text never reports success, Tailwind class tokens,
// and the BEM flag computed from the file being edited.
import { describe, expect, it, vi } from 'vitest';
import type { EditOp, SourceEntry } from '@codeframe/core';
import { EditService, type EditServiceDeps } from '../src/edit-service.js';
import { createStyleContext, parseEditOp } from '../src/helpers.js';

const PATH = '/proj/src/A.vue';
const SRC = '<template>\n  <h1 class="a">Oi</h1>\n</template>\n';
const entry: SourceEntry = { id: 'x', file: 'src/A.vue', line: 2, column: 3, tag: 'h1', kind: 'element', inFor: false, inIf: false, inSlot: false };

function setup() {
  const files = new Map([[PATH, SRC]]);
  const deps: EditServiceDeps = {
    root: '/proj',
    entry: (id) => (id === 'x' ? entry : undefined),
    refreshMap: vi.fn(async () => undefined),
    readFile: vi.fn(async (p: string) => files.get(p)!),
    writeFile: vi.fn(async (p: string, text: string) => {
      files.set(p, text);
      return text;
    }),
    isDirty: () => false,
    styleContext: () => ({ strategy: 'scoped', bem: false }),
    l10n: { t: (m: string) => m },
  };
  return { svc: new EditService(deps), deps, files };
}

describe('I4: EditService never answers ok for an edit that changed nothing', () => {
  it('removeClass of a class the template does not own is notFound and writes nothing', async () => {
    const { svc, deps } = setup();
    expect(await svc.edit({ kind: 'removeClass', id: 'x', className: 'v-btn' })).toEqual({ ok: false, reason: 'notFound', detail: null });
    expect(deps.writeFile).not.toHaveBeenCalled();
    expect(svc.historyState().canUndo).toBe(false);
  });

  it('an op whose result equals the file is unsupported with detail "nochange"', async () => {
    const { svc, deps } = setup();
    const ops: EditOp[] = [
      { kind: 'addClass', id: 'x', className: 'a' },
      { kind: 'setText', id: 'x', text: 'Oi' },
      { kind: 'setStyle', id: 'x', property: 'color', value: null, state: null },
    ];
    for (const op of ops) expect(await svc.edit(op)).toEqual({ ok: false, reason: 'unsupported', detail: 'nochange' });
    expect(deps.writeFile).not.toHaveBeenCalled();
  });
});

describe('I5: class names from Tailwind pass the message validation', () => {
  it.each(['md:p-4', 'hover:pt-4', 'w-[10px]', "content-['x']"])('%s', (className) =>
    expect(parseEditOp({ kind: 'addClass', id: 'x', className })).toEqual({ kind: 'addClass', id: 'x', className }),
  );
  it.each(['a b', 'a"b', 'a<b', 'a>b', 'a`b', ''])('refuses %j', (className) => expect(parseEditOp({ kind: 'removeClass', id: 'x', className })).toBeNull());
  it('ids and prop names stay strict tokens', () => {
    expect(parseEditOp({ kind: 'addClass', id: "a'b", className: 'x' })).toBeNull();
    expect(parseEditOp({ kind: 'setProp', id: 'x', name: "a'b", value: 'v' })).toBeNull();
  });
});

describe('minor 12: BEM is detected per edited file', () => {
  it('reads the project files once, but computes bem from each sample', () => {
    const read = vi.fn(() => ({ packageJson: '{"dependencies":{"vuetify":"^4"}}', config: null }));
    const ctx = createStyleContext(read);
    expect(ctx.get('<template><div class="app"></div></template>')).toEqual({ strategy: 'vuetify', bem: false });
    expect(ctx.get('<template><div class="page-header__title"></div></template>')).toEqual({ strategy: 'vuetify', bem: true });
    expect(ctx.get('<template><p>x</p></template>')).toEqual({ strategy: 'vuetify', bem: false });
    expect(read).toHaveBeenCalledTimes(1);
    ctx.reset();
    ctx.get('');
    expect(read).toHaveBeenCalledTimes(2);
  });
});
