import { describe, expect, it } from 'vitest';
import { History } from '../src/history.js';

const reader = (files: Record<string, string>) => async (path: string) => files[path] ?? null;

describe('History', () => {
  it('starts empty', () => {
    expect(new History().state()).toEqual({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
  });

  it('undo returns the before text and moves the entry to redo', async () => {
    const h = new History();
    h.push({ label: 'Text', files: [{ path: '/p/A.vue', before: 'a', after: 'b' }] });
    expect(h.state()).toEqual({ canUndo: true, canRedo: false, undoLabel: 'Text', redoLabel: null });
    expect(await h.undo(reader({ '/p/A.vue': 'b' }))).toEqual({ ok: true, label: 'Text', writes: [{ path: '/p/A.vue', text: 'a' }] });
    expect(h.state()).toEqual({ canUndo: false, canRedo: true, undoLabel: null, redoLabel: 'Text' });
    expect(await h.redo(reader({ '/p/A.vue': 'a' }))).toEqual({ ok: true, label: 'Text', writes: [{ path: '/p/A.vue', text: 'b' }] });
    expect(h.state().canUndo).toBe(true);
  });

  it('drops a stale entry when the file changed outside', async () => {
    const h = new History();
    h.push({ label: 'Text', files: [{ path: '/p/A.vue', before: 'a', after: 'b' }] });
    expect(await h.undo(reader({ '/p/A.vue': 'changed' }))).toEqual({ ok: false, reason: 'stale' });
    expect(h.state()).toEqual({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
  });

  it('a new push clears redo', async () => {
    const h = new History();
    h.push({ label: 'A', files: [{ path: '/p', before: '0', after: '1' }] });
    await h.undo(reader({ '/p': '1' }));
    h.push({ label: 'B', files: [{ path: '/p', before: '0', after: '2' }] });
    expect(h.state()).toEqual({ canUndo: true, canRedo: false, undoLabel: 'B', redoLabel: null });
  });

  it('keeps at most 100 entries', async () => {
    const h = new History();
    for (let i = 0; i < 105; i++) h.push({ label: `L${i}`, files: [{ path: '/p', before: String(i), after: String(i + 1) }] });
    let n = 0;
    let text = '105';
    for (;;) {
      const r = await h.undo(reader({ '/p': text }));
      if (!r.ok) break;
      text = r.writes[0].text;
      n++;
    }
    expect(n).toBe(100);
    expect(text).toBe('5');
  });

  it('empty undo/redo', async () => {
    const h = new History();
    expect(await h.undo(reader({}))).toEqual({ ok: false, reason: 'empty' });
    expect(await h.redo(reader({}))).toEqual({ ok: false, reason: 'empty' });
  });
});
