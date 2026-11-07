import type { HistoryState } from '@codeframe/core';

/** Absolute paths with the whole text before and after one edit. */
export type HistoryFile = { path: string; before: string; after: string };
export type HistoryEntry = { label: string; files: HistoryFile[] };

/**
 * `writes` are what the caller must write to apply the step; the stacks already moved.
 * `blocked`: the gate said no (e.g. a file became dirty); nothing moved.
 */
export type UndoResult = { ok: true; label: string; writes: { path: string; text: string }[] } | { ok: false; reason: 'empty' | 'stale' | 'blocked' };

/** Reads the current text of a file; null when it cannot be read. */
export type ReadText = (path: string) => Promise<string | null>;

/** Last check right before the stacks move and the caller writes; false keeps the entry. */
export type Gate = (entry: HistoryEntry) => boolean;

const LIMIT = 100;

/**
 * Codeframe's own undo/redo (separate from the editor's). A step only applies when every file still
 * holds the text Codeframe left there; otherwise it is `stale` and dropped, so a change made outside
 * is never overwritten.
 */
export class History {
  private done: HistoryEntry[] = [];
  private undone: HistoryEntry[] = [];

  push(e: HistoryEntry): void {
    this.done.push(e);
    if (this.done.length > LIMIT) this.done.splice(0, this.done.length - LIMIT);
    this.undone = [];
  }

  /** The entry the next undo / redo would apply. */
  peek(which: 'undo' | 'redo'): HistoryEntry | undefined {
    const stack = which === 'undo' ? this.done : this.undone;
    return stack[stack.length - 1];
  }

  undo(read: ReadText, gate?: Gate): Promise<UndoResult> {
    return this.step(this.done, this.undone, 'after', 'before', read, gate);
  }

  redo(read: ReadText, gate?: Gate): Promise<UndoResult> {
    return this.step(this.undone, this.done, 'before', 'after', read, gate);
  }

  /**
   * The text actually saved by the last undo / redo (save participants such as format on save may
   * change it), so the next step compares against what is really in the file.
   */
  saved(which: 'undo' | 'redo', path: string, text: string): void {
    const e = this.peek(which === 'undo' ? 'redo' : 'undo');
    const f = e?.files.find((x) => x.path === path);
    if (f) f[which === 'undo' ? 'before' : 'after'] = text;
  }

  state(): HistoryState {
    return {
      canUndo: this.done.length > 0,
      canRedo: this.undone.length > 0,
      undoLabel: this.peek('undo')?.label ?? null,
      redoLabel: this.peek('redo')?.label ?? null,
    };
  }

  private async step(
    from: HistoryEntry[],
    to: HistoryEntry[],
    expect: 'before' | 'after',
    target: 'before' | 'after',
    read: ReadText,
    gate?: Gate,
  ): Promise<UndoResult> {
    const e = from[from.length - 1];
    if (!e) return { ok: false, reason: 'empty' };
    for (const f of e.files) {
      if ((await read(f.path)) !== f[expect]) {
        if (from.includes(e)) from.splice(from.indexOf(e), 1);
        return { ok: false, reason: 'stale' };
      }
    }
    if (gate && !gate(e)) return { ok: false, reason: 'blocked' };
    from.splice(from.indexOf(e), 1);
    to.push(e);
    return { ok: true, label: e.label, writes: e.files.map((f) => ({ path: f.path, text: f[target] })) };
  }
}
