import type { SourceEntry } from '@codeframe/core';

export class SourceIndex {
  private entries = new Map<string, SourceEntry>();

  constructor(private readonly fetchMap: () => Promise<SourceEntry[]>) {}

  async refresh(): Promise<void> {
    const list = await this.fetchMap();
    this.entries = new Map(list.map((e) => [e.id, e]));
  }

  get(id: string): SourceEntry | undefined {
    return this.entries.get(id);
  }

  /** Same string as `vscode.Uri.file(join(root, e.file)).toString()`. */
  fileUri(root: string, e: SourceEntry): string {
    let path = `${root.replace(/\\/g, '/').replace(/\/+$/, '')}/${e.file}`;
    if (/^[a-zA-Z]:/.test(path)) path = `/${path[0].toLowerCase()}${path.slice(1)}`;
    else if (!path.startsWith('/')) path = `/${path}`;
    const encoded = path
      .split('/')
      .map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
      .join('/');
    return `file://${encoded}`;
  }
}

export function readSnippet(text: string, line: number, context = 3): { startLine: number; lines: string[]; highlight: number } {
  const all = text.split(/\r?\n/);
  const startLine = Math.max(1, line - context);
  const endLine = Math.min(all.length, line + context);
  return { startLine, lines: all.slice(startLine - 1, endLine), highlight: line };
}
