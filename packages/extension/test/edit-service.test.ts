import { describe, expect, it, vi } from 'vitest';
import { cfId, type EditOp, type SourceEntry } from '@codeframe/core';
import { EditService, editLabel, type EditServiceDeps } from '../src/edit-service.js';
import { parseWebviewMessage } from '../src/helpers.js';

const ROOT = '/proj';
const PATH = '/proj/src/A.vue';
const SRC = '<template>\n  <h1 class="a">Oi</h1>\n</template>\n';
const ent = (line = 2, file = 'src/A.vue'): SourceEntry => ({ id: 'x', file, line, column: 3, tag: 'h1', kind: 'element', inFor: false, inIf: false, inSlot: false });
const setText = (text: string): EditOp => ({ kind: 'setText', id: 'x', text });

/** pt-BR-ish fake translator, so the test proves labels go through l10n. */
const PT: Record<string, string> = { Text: 'Texto', 'Padding top': 'Padding superior', 'Class {0}': 'Classe {0}', 'Prop {0}': 'Prop {0}', '{0} ({1})': '{0} ({1})' };
const l10n = { t: (msg: string, ...args: unknown[]) => (PT[msg] ?? msg).replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)])) };

function setup(over: Partial<EditServiceDeps> = {}, entry: SourceEntry | null = ent()) {
  const files = new Map<string, string>([[PATH, SRC]]);
  let current: SourceEntry | undefined = entry ?? undefined;
  const deps: EditServiceDeps = {
    root: ROOT,
    entry: (id) => (id === 'x' ? current : undefined),
    refreshMap: vi.fn(async () => undefined),
    readFile: vi.fn(async (p: string) => {
      const t = files.get(p);
      if (t === undefined) throw new Error('ENOENT');
      return t;
    }),
    writeFile: vi.fn(async (p: string, text: string): Promise<string | null> => {
      files.set(p, text);
      return text;
    }),
    isDirty: vi.fn(() => false),
    styleContext: vi.fn(() => ({ strategy: 'scoped' as const, bem: false })),
    l10n,
    ...over,
  };
  return { svc: new EditService(deps), deps, files, setEntry: (e: SourceEntry | undefined) => (current = e) };
}

describe('EditService.edit', () => {
  it('writes the engine result and records history', async () => {
    const { svc, files, deps } = setup();
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau'));
    expect(deps.writeFile).toHaveBeenCalledWith(PATH, SRC.replace('Oi', 'Tchau'));
    expect(svc.historyState()).toEqual({ canUndo: true, canRedo: false, undoLabel: 'Texto', redoLabel: null });
  });

  it('refuses when the document is dirty', async () => {
    const { svc, deps, files } = setup({ isDirty: vi.fn(() => true) });
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: false, reason: 'dirty', detail: null });
    expect(deps.writeFile).not.toHaveBeenCalled();
    expect(files.get(PATH)).toBe(SRC);
    expect(svc.historyState().canUndo).toBe(false);
  });

  it('refuses a file outside the root', async () => {
    const { svc, deps } = setup({}, ent(2, '../x.vue'));
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: false, reason: 'outsideRoot', detail: null });
    expect(deps.readFile).not.toHaveBeenCalled();
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it('refreshes the map once on stale and retries', async () => {
    const { svc, deps, files, setEntry } = setup({}, ent(1));
    (deps.refreshMap as ReturnType<typeof vi.fn>).mockImplementation(async () => setEntry(ent(2)));
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: true });
    expect(deps.refreshMap).toHaveBeenCalledTimes(1);
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau'));
  });

  it('waits for the map to catch up: stale for a few refreshes, then fine', async () => {
    const { svc, deps, files, setEntry } = setup({ staleRetry: { attempts: 5, delayMs: 1 } }, ent(1));
    let n = 0;
    (deps.refreshMap as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      if (++n === 3) setEntry(ent(2));
    });
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: true });
    expect(deps.refreshMap).toHaveBeenCalledTimes(3);
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau'));
  });

  it('fails stale without writing when the refreshed map is still stale', async () => {
    const { svc, deps } = setup({ staleRetry: { attempts: 3, delayMs: 1 } }, ent(1));
    expect(await svc.edit(setText('Tchau'))).toMatchObject({ ok: false, reason: 'stale' });
    expect(deps.refreshMap).toHaveBeenCalledTimes(3);
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it('notFound when the id is unknown even after a refresh', async () => {
    const { svc, deps } = setup({}, null);
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: false, reason: 'notFound', detail: null });
    expect(deps.refreshMap).toHaveBeenCalledTimes(1);
  });

  it('writeFailed when the write is refused', async () => {
    const { svc } = setup({ writeFile: vi.fn(async () => null) });
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: false, reason: 'writeFailed', detail: null });
    expect(svc.historyState().canUndo).toBe(false);
  });

  it('passes the edited file as the style sample and its base name', async () => {
    const { svc, deps } = setup();
    await svc.edit({ kind: 'setStyle', id: 'x', property: 'padding-top', value: '8px', state: null });
    expect(deps.styleContext).toHaveBeenCalledWith(SRC);
    expect(svc.historyState().undoLabel).toBe('Padding superior');
  });
});

describe('EditService ordering', () => {
  it('applies concurrent edits one after another, so none is lost', async () => {
    const { svc, files } = setup();
    const [a, b] = await Promise.all([svc.edit(setText('Tchau')), svc.edit({ kind: 'addClass', id: 'x', className: 'b' })]);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(files.get(PATH)).toContain('Tchau');
    expect(files.get(PATH)).toMatch(/class="a b"/);
    expect(await svc.undo()).toEqual({ ok: true });
    expect(await svc.undo()).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC);
  });
});

describe('EditService history', () => {
  it('undo restores before; redo reapplies', async () => {
    const { svc, files } = setup();
    await svc.edit(setText('Tchau'));
    expect(await svc.undo()).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC);
    expect(svc.historyState()).toEqual({ canUndo: false, canRedo: true, undoLabel: null, redoLabel: 'Texto' });
    expect(await svc.redo()).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau'));
  });

  it('undo fails stale when the file changed outside', async () => {
    const { svc, files, deps } = setup();
    await svc.edit(setText('Tchau'));
    files.set(PATH, 'something else');
    (deps.writeFile as ReturnType<typeof vi.fn>).mockClear();
    expect(await svc.undo()).toEqual({ ok: false, reason: 'stale' });
    expect(deps.writeFile).not.toHaveBeenCalled();
    expect(svc.historyState().canUndo).toBe(false);
  });

  it('undo refuses a dirty file and keeps the entry', async () => {
    const dirty = vi.fn(() => false);
    const { svc } = setup({ isDirty: dirty });
    await svc.edit(setText('Tchau'));
    dirty.mockReturnValue(true);
    expect(await svc.undo()).toEqual({ ok: false, reason: 'dirty' });
    expect(svc.historyState().canUndo).toBe(true);
  });
});

describe('EditService with save participants', () => {
  /** Format on save: the saved text is not the engine's text. */
  const formatting = (files: () => Map<string, string>) =>
    vi.fn(async (p: string, text: string): Promise<string | null> => {
      const saved = text.replace(/\n*$/, '\n\n');
      files().set(p, saved);
      return saved;
    });

  it('records the saved text, so undo and redo still work', async () => {
    let fs: Map<string, string> = new Map();
    const { svc, files } = setup({ writeFile: formatting(() => fs) });
    fs = files;
    expect(await svc.edit(setText('Tchau'))).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau') + '\n');
    expect(await svc.undo()).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC + '\n');
    expect(await svc.redo()).toEqual({ ok: true });
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau') + '\n');
    expect(await svc.undo()).toEqual({ ok: true });
  });
});

describe('EditService dirty during a step', () => {
  it('re-checks dirty right before writing and keeps the entry', async () => {
    let dirty = false;
    const { svc, deps, files } = setup({ isDirty: () => dirty });
    await svc.edit(setText('Tchau'));
    const read = deps.readFile as ReturnType<typeof vi.fn>;
    const original = read.getMockImplementation()!;
    read.mockImplementation(async (p: string) => {
      dirty = true; // the user types while the step reads the file
      return original(p);
    });
    (deps.writeFile as ReturnType<typeof vi.fn>).mockClear();
    expect(await svc.undo()).toEqual({ ok: false, reason: 'dirty' });
    expect(deps.writeFile).not.toHaveBeenCalled();
    expect(files.get(PATH)).toBe(SRC.replace('Oi', 'Tchau'));
    expect(svc.historyState().canUndo).toBe(true);
  });
});

describe('EditService.describe', () => {
  it('describes the node', async () => {
    const { svc } = setup();
    expect(await svc.describe('x')).toMatchObject({ tag: 'h1', staticClasses: ['a'] });
  });
  it('null outside the root', async () => {
    const { svc } = setup({}, ent(2, '../x.vue'));
    expect(await svc.describe('x')).toBeNull();
  });
});

describe('editLabel', () => {
  it('builds localized labels from the op', () => {
    expect(editLabel({ kind: 'setText', id: 'x', text: 'a' }, l10n)).toBe('Texto');
    expect(editLabel({ kind: 'delete', id: 'x' }, l10n, 'h1')).toBe('Delete h1');
    expect(editLabel({ kind: 'wrap', id: 'x', layout: 'grid' }, l10n)).toBe('Wrap in grid');
    expect(editLabel({ kind: 'wrap', id: 'x', layout: 'flex-row' }, l10n)).toBe('Wrap in flex');
    expect(editLabel({ kind: 'insert', id: 'x', position: 'after', node: { type: 'component', name: 'VBtn', file: null } }, l10n)).toBe('Insert VBtn');
    expect(editLabel({ kind: 'insert', id: 'x', position: 'after', node: { type: 'element', tag: 'p', text: null } }, l10n)).toBe('Insert p');
    expect(editLabel({ kind: 'removeImport', id: 'x', name: 'Foo' }, l10n)).toBe('Remove import Foo');
    expect(editLabel({ kind: 'setStyle', id: 'x', property: 'grid-row', value: '1', state: null }, l10n)).toBe('Grid row');
    expect(editLabel({ kind: 'setProp', id: 'x', name: 'size', value: 1 }, l10n)).toBe('Prop size');
    expect(editLabel({ kind: 'addClass', id: 'x', className: 'pa-4' }, l10n)).toBe('Classe pa-4');
    expect(editLabel({ kind: 'removeClass', id: 'x', className: 'pa-4' }, l10n)).toBe('Classe pa-4');
    expect(editLabel({ kind: 'setStyle', id: 'x', property: 'padding-top', value: '1px', state: null }, l10n)).toBe('Padding superior');
    expect(editLabel({ kind: 'setStyle', id: 'x', property: 'padding-top', value: '1px', state: 'hover' }, l10n)).toBe('Padding superior (:hover)');
  });
});

describe('parseWebviewMessage (edit messages)', () => {
  it('accepts a valid edit', () => {
    const op = { kind: 'setStyle', id: 'x', property: 'padding-top', value: '8px', state: null };
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op })).toEqual({ type: 'edit', requestId: 1, op });
    const prop = { kind: 'setProp', id: 'x', name: 'disabled', value: true };
    expect(parseWebviewMessage({ type: 'edit', requestId: 2, op: prop })).toEqual({ type: 'edit', requestId: 2, op: prop });
    const cls = { kind: 'addClass', id: 'x', className: 'pa-4' };
    expect(parseWebviewMessage({ type: 'edit', requestId: 3, op: cls })).toEqual({ type: 'edit', requestId: 3, op: cls });
    const text = { kind: 'setText', id: 'x', text: 'Oi' };
    expect(parseWebviewMessage({ type: 'edit', requestId: 4, op: text })).toEqual({ type: 'edit', requestId: 4, op: text });
  });
  it('drops extra fields from the op', () => {
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setText', id: 'x', text: 'Oi', evil: 1 } })).toEqual({
      type: 'edit',
      requestId: 1,
      op: { kind: 'setText', id: 'x', text: 'Oi' },
    });
  });
  it('rejects an unknown kind or property', () => {
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'rm', id: 'x' } })).toBeNull();
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setStyle', id: 'x', property: 'position', value: 'fixed', state: null } })).toBeNull();
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setStyle', id: 'x', property: 'color', value: 'red', state: 'visited' } })).toBeNull();
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setProp', id: 'x', name: 'a', value: {} } })).toBeNull();
    expect(parseWebviewMessage({ type: 'edit', op: { kind: 'setText', id: 'x', text: 'Oi' } })).toBeNull();
  });
  it('rejects empty ids, names and classes, or ones with spaces or quotes', () => {
    for (const id of ['', 'a b', 'a"b', "a'b"]) expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setText', id, text: 'Oi' } })).toBeNull();
    // `'` is allowed in a class name (Tailwind `content-['x']`); the engine refuses it in a single-quoted attribute.
    for (const className of ['', 'a b', 'a"b', 'a<b', 'a\tb'])
      expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'addClass', id: 'x', className } })).toBeNull();
    for (const name of ['', 'a b', 'a"b', "a'b"]) expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setProp', id: 'x', name, value: 1 } })).toBeNull();
  });
  it('treats a missing style state as null', () => {
    expect(parseWebviewMessage({ type: 'edit', requestId: 1, op: { kind: 'setStyle', id: 'x', property: 'color', value: 'red' } })).toEqual({
      type: 'edit',
      requestId: 1,
      op: { kind: 'setStyle', id: 'x', property: 'color', value: 'red', state: null },
    });
  });
  it('accepts describe, undo, redo', () => {
    expect(parseWebviewMessage({ type: 'describe', id: 'x' })).toEqual({ type: 'describe', id: 'x' });
    expect(parseWebviewMessage({ type: 'describe' })).toBeNull();
    expect(parseWebviewMessage({ type: 'undo' })).toEqual({ type: 'undo' });
    expect(parseWebviewMessage({ type: 'redo' })).toEqual({ type: 'redo' });
  });
});

describe('EditService structure ops', () => {
  const MOVE_SRC = '<template>\n  <div>\n    <h1>A</h1>\n    <p>B</p>\n  </div>\n</template>\n';
  const e = (id: string, line: number, tag: string, file = 'src/App.vue', kind: SourceEntry['kind'] = 'element'): SourceEntry => ({ id, file, line, column: 5, tag, kind, inFor: false, inIf: false, inSlot: false });
  const APP = '/proj/src/App.vue';
  function moveSetup(entries: Record<string, SourceEntry>, src = MOVE_SRC) {
    const files = new Map<string, string>([[APP, src]]);
    const map = { ...entries };
    const deps: EditServiceDeps = {
      root: ROOT,
      entry: (id) => map[id],
      refreshMap: vi.fn(async () => undefined),
      readFile: async (p) => files.get(p)!,
      writeFile: async (p, t) => (files.set(p, t), t),
      isDirty: () => false,
      styleContext: () => ({ strategy: 'scoped' as const, bem: false }),
      l10n,
      staleRetry: { attempts: 0, delayMs: 0 },
    };
    return { svc: new EditService(deps), deps, files };
  }
  const h1 = e('a', 3, 'h1');
  const p = e('b', 4, 'p');

  it('move writes and returns selectId of the moved element', async () => {
    const { svc, files } = moveSetup({ a: h1, b: p });
    const r = await svc.edit({ kind: 'move', id: 'a', refId: 'b', position: 'after' });
    expect(r.ok).toBe(true);
    const text = files.get(APP)!;
    expect(text.indexOf('<p>')).toBeLessThan(text.indexOf('<h1>'));
    expect(r).toEqual({ ok: true, selectId: cfId('src/App.vue', text.indexOf('<h1>')) });
    expect(svc.historyState().undoLabel).toBe('Move h1');
  });

  it('move across files is refused without reading', async () => {
    const { svc, deps, files } = moveSetup({ a: h1, b: e('b', 4, 'p', 'src/B.vue') });
    expect(await svc.edit({ kind: 'move', id: 'a', refId: 'b', position: 'after' })).toEqual({ ok: false, reason: 'unsupported', detail: 'crossFile' });
    expect(files.get(APP)).toBe(MOVE_SRC);
    expect(vi.mocked(deps.refreshMap)).not.toHaveBeenCalled();
  });

  it('unknown ref refreshes the map once, then notFound', async () => {
    const { svc, deps } = moveSetup({ a: h1 });
    expect(await svc.edit({ kind: 'move', id: 'a', refId: 'zzz', position: 'after' })).toEqual({ ok: false, reason: 'notFound', detail: null });
    expect(vi.mocked(deps.refreshMap)).toHaveBeenCalledTimes(1);
  });

  it('deleting a component reports its unused import', async () => {
    const src = "<script setup>\nimport Foo from './Foo.vue'\n</script>\n<template>\n  <div>\n    <Foo />\n  </div>\n</template>\n";
    const { svc } = moveSetup({ f: e('f', 6, 'Foo', 'src/App.vue', 'component') }, src);
    const r = await svc.edit({ kind: 'delete', id: 'f' });
    expect(r).toMatchObject({ ok: true, unusedImport: 'Foo' });
  });

  it('undo of a move restores the file byte for byte', async () => {
    const { svc, files } = moveSetup({ a: h1, b: p });
    await svc.edit({ kind: 'move', id: 'a', refId: 'b', position: 'after' });
    expect(files.get(APP)).not.toBe(MOVE_SRC);
    expect(await svc.undo()).toEqual({ ok: true });
    expect(files.get(APP)).toBe(MOVE_SRC);
  });
});
