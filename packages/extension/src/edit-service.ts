import { cfId, type EditFailure, EditOp, HistoryState, NodeInfo, SourceEntry, StyleProp } from '@codeframe/core';
import { applyEdit, describeNode, type StyleContext } from '@codeframe/edit-engine';
import { resolveInside } from './helpers.js';
import { History } from './history.js';

/** `vscode.l10n` in the extension; a fake in tests. */
export type L10n = { t(message: string, ...args: Array<string | number | boolean>): string };

/** Everything the service touches, injected so it stays free of `vscode`. */
export type EditServiceDeps = {
  root: string;
  /** The map entry for an element id. */
  entry: (id: string) => SourceEntry | undefined;
  /** Re-fetches the map from Vite. */
  refreshMap: () => Promise<void>;
  /** Text of an absolute path as the editor sees it (throws when missing). */
  readFile: (absPath: string) => Promise<string>;
  /**
   * Replaces the whole text and saves. Returns the text actually saved (save participants such as
   * format on save may change it), or null when the editor refused.
   */
  writeFile: (absPath: string, text: string) => Promise<string | null>;
  /** True when the file has unsaved changes in an editor. */
  isDirty: (absPath: string) => boolean;
  /** Style context of the project; `sample` is the template being edited. */
  styleContext: (sample: string) => StyleContext;
  l10n: L10n;
  /**
   * How long a `stale` answer waits for the map to catch up (the plugin only updates it when Vite
   * transforms the file again after a write). Default: up to 5 refreshes, 200 ms apart.
   */
  staleRetry?: { attempts: number; delayMs: number };
};

export type EditOutcome = { ok: true; selectId?: string; unusedImport?: string } | { ok: false; reason: EditFailure; detail: string | null };
export type StepOutcome = { ok: true } | { ok: false; reason: 'empty' | 'stale' | 'dirty' | 'writeFailed' };

const fail = (reason: EditFailure, detail: string | null = null): EditOutcome => ({ ok: false, reason, detail });
const baseName = (file: string) => file.replace(/\\/g, '/').split('/').pop()!.replace(/\.[^.]*$/, '');

/** Applies edits through the engine, never on dirty files or outside the root, and keeps the undo history. */
export class EditService {
  private readonly history = new History();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: EditServiceDeps) {}

  /** Edits, undo and redo run one at a time: each reads what the previous one wrote. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  edit(op: EditOp): Promise<EditOutcome> {
    return this.serial(() => this.editNow(op));
  }

  private async editNow(op: EditOp): Promise<EditOutcome> {
    const { deps } = this;
    let refreshed = false;
    let staleRetries = 0;
    const { attempts, delayMs } = deps.staleRetry ?? { attempts: 5, delayMs: 200 };
    const refresh = async () => {
      if (refreshed && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      refreshed = true;
      await deps.refreshMap().catch(() => undefined);
    };
    for (;;) {
      let entry = deps.entry(op.id);
      if (!entry && !refreshed) {
        await refresh();
        entry = deps.entry(op.id);
      }
      if (!entry) return fail('notFound');
      let ref: SourceEntry | null = null;
      if (op.kind === 'move') {
        let found = deps.entry(op.refId);
        if (!found && !refreshed) {
          await refresh();
          found = deps.entry(op.refId);
        }
        if (!found) return fail('notFound');
        if (found.file !== entry.file) return fail('unsupported', 'crossFile');
        ref = found;
      }
      const path = resolveInside(deps.root, entry.file);
      if (!path) return fail('outsideRoot');
      if (deps.isDirty(path)) return fail('dirty');
      let source: string;
      try {
        source = await deps.readFile(path);
      } catch {
        return fail('notFound');
      }
      let r: ReturnType<typeof applyEdit>;
      try {
        r = applyEdit(source, entry, op, deps.styleContext(source), baseName(entry.file), ref);
      } catch (err) {
        // A source the engine did not expect: answer instead of leaving the panel waiting.
        return fail('unsupported', String(err));
      }
      if (!r.ok) {
        // The map may be behind a write made a moment ago: refresh a few times before giving up.
        if (r.reason === 'stale' && staleRetries < attempts) {
          staleRetries++;
          await refresh();
          continue;
        }
        return fail(r.reason, r.detail);
      }
      // Nothing to write is never a success: the panel would claim a change the code does not have.
      if (r.text === source) return fail('unsupported', 'nochange');
      // The read was async: re-check the editor before writing.
      if (deps.isDirty(path)) return fail('dirty');
      const saved = await this.write(path, r.text);
      if (saved === null) return fail('writeFailed');
      const tag = op.kind === 'insert' ? (op.node.type === 'element' ? op.node.tag : op.node.name) : entry.tag;
      this.history.push({ label: editLabel(op, deps.l10n, tag), files: [{ path, before: source, after: saved }] });
      const out: EditOutcome = { ok: true };
      if (r.select !== undefined) out.selectId = cfId(entry.file, r.select);
      if (r.unusedImport !== undefined) out.unusedImport = r.unusedImport;
      return out;
    }
  }

  async describe(id: string): Promise<NodeInfo | null> {
    // Unknown id or a node that moved: the map may be behind the file, so refresh once.
    for (let attempt = 0; ; attempt++) {
      const entry = this.deps.entry(id);
      if (entry) {
        const path = resolveInside(this.deps.root, entry.file);
        if (!path) return null;
        const info = await this.deps.readFile(path).then(
          (source) => {
            try {
              return describeNode(source, entry);
            } catch {
              return null;
            }
          },
          () => null,
        );
        if (info) return info;
      }
      if (attempt > 0) return null;
      await this.deps.refreshMap().catch(() => undefined);
    }
  }

  undo(): Promise<StepOutcome> {
    return this.serial(() => this.step('undo'));
  }

  redo(): Promise<StepOutcome> {
    return this.serial(() => this.step('redo'));
  }

  historyState(): HistoryState {
    return this.history.state();
  }

  private async step(which: 'undo' | 'redo'): Promise<StepOutcome> {
    const next = this.history.peek(which);
    if (!next) return { ok: false, reason: 'empty' };
    if (next.files.some((f) => this.deps.isDirty(f.path))) return { ok: false, reason: 'dirty' };
    const read = (p: string) => this.deps.readFile(p).catch(() => null);
    // Re-checked after the async reads, right before the stacks move and the files are written.
    const clean = (e: { files: { path: string }[] }) => !e.files.some((f) => this.deps.isDirty(f.path));
    const r = which === 'undo' ? await this.history.undo(read, clean) : await this.history.redo(read, clean);
    if (!r.ok) return { ok: false, reason: r.reason === 'blocked' ? 'dirty' : r.reason };
    for (const w of r.writes) {
      const saved = await this.write(w.path, w.text);
      if (saved === null) return { ok: false, reason: 'writeFailed' };
      this.history.saved(which, w.path, saved);
    }
    return { ok: true };
  }

  /** The saved text, or null when the write failed. */
  private async write(path: string, text: string): Promise<string | null> {
    try {
      return await this.deps.writeFile(path, text);
    } catch {
      return null;
    }
  }
}

/** History label of an edit, localized ("Padding top" / "Padding superior"). */
export function editLabel(op: EditOp, l10n: L10n, tag = ''): string {
  switch (op.kind) {
    case 'setText':
      return l10n.t('Text');
    case 'setProp':
      return l10n.t('Prop {0}', op.name);
    case 'addClass':
    case 'removeClass':
      return l10n.t('Class {0}', op.className);
    case 'setStyle': {
      const label = styleLabel(op.property, l10n);
      return op.state ? l10n.t('{0} ({1})', label, `:${op.state}`) : label;
    }
    case 'delete':
      return l10n.t('Delete {0}', tag);
    case 'duplicate':
      return l10n.t('Duplicate {0}', tag);
    case 'move':
      return l10n.t('Move {0}', tag);
    case 'insert':
      return l10n.t('Insert {0}', op.node.type === 'element' ? op.node.tag : op.node.name);
    case 'wrap':
      return op.layout === 'grid' ? l10n.t('Wrap in grid') : l10n.t('Wrap in flex');
    case 'unwrap':
      return l10n.t('Unwrap {0}', tag);
    case 'removeImport':
      return l10n.t('Remove import {0}', op.name);
  }
}

function styleLabel(p: StyleProp, l10n: L10n): string {
  switch (p) {
    case 'margin-top':
      return l10n.t('Margin top');
    case 'margin-right':
      return l10n.t('Margin right');
    case 'margin-bottom':
      return l10n.t('Margin bottom');
    case 'margin-left':
      return l10n.t('Margin left');
    case 'padding-top':
      return l10n.t('Padding top');
    case 'padding-right':
      return l10n.t('Padding right');
    case 'padding-bottom':
      return l10n.t('Padding bottom');
    case 'padding-left':
      return l10n.t('Padding left');
    case 'gap':
      return l10n.t('Gap');
    case 'row-gap':
      return l10n.t('Row gap');
    case 'column-gap':
      return l10n.t('Column gap');
    case 'width':
      return l10n.t('Width');
    case 'height':
      return l10n.t('Height');
    case 'min-width':
      return l10n.t('Min width');
    case 'max-width':
      return l10n.t('Max width');
    case 'min-height':
      return l10n.t('Min height');
    case 'max-height':
      return l10n.t('Max height');
    case 'display':
      return l10n.t('Display');
    case 'flex-direction':
      return l10n.t('Direction');
    case 'flex-wrap':
      return l10n.t('Wrap');
    case 'justify-content':
      return l10n.t('Justify');
    case 'align-items':
      return l10n.t('Align');
    case 'grid-template-columns':
      return l10n.t('Grid columns');
    case 'grid-template-rows':
      return l10n.t('Grid rows');
    case 'grid-column':
      return l10n.t('Grid column');
    case 'grid-row':
      return l10n.t('Grid row');
    case 'background-color':
      return l10n.t('Background');
    case 'color':
      return l10n.t('Text color');
    case 'opacity':
      return l10n.t('Opacity');
    case 'border-top-left-radius':
      return l10n.t('Radius top left');
    case 'border-top-right-radius':
      return l10n.t('Radius top right');
    case 'border-bottom-right-radius':
      return l10n.t('Radius bottom right');
    case 'border-bottom-left-radius':
      return l10n.t('Radius bottom left');
    case 'border-top-width':
      return l10n.t('Border top');
    case 'border-right-width':
      return l10n.t('Border right');
    case 'border-bottom-width':
      return l10n.t('Border bottom');
    case 'border-left-width':
      return l10n.t('Border left');
    case 'border-style':
      return l10n.t('Border style');
    case 'border-color':
      return l10n.t('Border color');
    case 'font-family':
      return l10n.t('Font');
    case 'font-size':
      return l10n.t('Font size');
    case 'font-weight':
      return l10n.t('Font weight');
    case 'line-height':
      return l10n.t('Line height');
    case 'letter-spacing':
      return l10n.t('Letter spacing');
    case 'text-align':
      return l10n.t('Text align');
  }
}
