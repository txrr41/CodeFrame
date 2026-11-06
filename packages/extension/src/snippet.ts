import type { ExtToWebview, SourceEntry } from '@codeframe/core';
import { resolveInside } from './helpers.js';
import { readSnippet } from './source-index.js';

export type SnippetDeps = {
  root: string;
  find: (id: string) => SourceEntry | undefined;
  /** Re-fetches the map from Vite. */
  refresh: () => Promise<void>;
  readText: (absPath: string) => Promise<string>;
};

/** Always answers: `snippet` when the code can be shown, `snippetError` otherwise (so the UI never stays busy). */
export async function snippetReply(id: string, deps: SnippetDeps): Promise<Extract<ExtToWebview, { type: 'snippet' | 'snippetError' }>> {
  const fail = { type: 'snippetError' as const, id };
  let entry = deps.find(id);
  if (!entry) {
    await deps.refresh().catch(() => undefined);
    entry = deps.find(id);
  }
  const path = entry ? resolveInside(deps.root, entry.file) : null;
  if (!entry || !path) return fail;
  try {
    const s = readSnippet(await deps.readText(path), entry.line);
    return { type: 'snippet', id, file: entry.file, line: s.highlight, startLine: s.startLine, text: s.lines.join('\n') };
  } catch {
    return fail;
  }
}
