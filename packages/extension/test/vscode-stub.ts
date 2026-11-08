/* Minimal `vscode` stand-in for unit tests (aliased in vitest.config.ts). Only what src/actions.ts touches. */
import { vi } from 'vitest';

export class Uri {
  private constructor(
    readonly scheme: string,
    readonly path: string,
    readonly query = '',
  ) {}
  static file(p: string): Uri {
    return new Uri('file', p.replace(/\\/g, '/'));
  }
  static from(c: { scheme: string; path: string; query?: string }): Uri {
    return new Uri(c.scheme, c.path, c.query ?? '');
  }
  static joinPath(base: Uri, ...parts: string[]): Uri {
    return new Uri(base.scheme, [base.path.replace(/\/+$/, ''), ...parts].join('/'));
  }
  get fsPath(): string {
    return this.path;
  }
  toString(): string {
    return `${this.scheme}:${this.path}${this.query ? `?${this.query}` : ''}`;
  }
}

export class Position {
  constructor(
    readonly line: number,
    readonly character: number,
  ) {}
}
export class Range {
  constructor(
    readonly start: Position,
    readonly end: Position,
  ) {}
}
export class Selection extends Range {
  constructor(anchor: Position, active: Position) {
    super(anchor, active);
  }
}

export enum ViewColumn {
  Active = -1,
  Beside = -2,
  One = 1,
}

export class EventEmitter<T> {
  private listeners = new Set<(e: T) => void>();
  event = (l: (e: T) => void) => {
    this.listeners.add(l);
    return { dispose: () => this.listeners.delete(l) };
  };
  fire(e: T): void {
    for (const l of this.listeners) l(e);
  }
  dispose(): void {
    this.listeners.clear();
  }
}

const format = (msg: string, args: unknown[]) => msg.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)]));

export type FakeTerminal = { name: string; show: ReturnType<typeof vi.fn>; sendText: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> };

export const window = {
  terminals: [] as FakeTerminal[],
  createTerminal: vi.fn((opts: { name: string }) => {
    const t: FakeTerminal = { name: opts.name, show: vi.fn(), sendText: vi.fn(), dispose: vi.fn(() => window.terminals.splice(window.terminals.indexOf(t), 1)) };
    window.terminals.push(t);
    return t;
  }),
  showInformationMessage: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  showWarningMessage: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  showErrorMessage: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  showTextDocument: vi.fn(async (..._args: unknown[]) => ({ selection: undefined as unknown, revealRange: vi.fn() })),
};

export const files = new Map<string, string>();
export const settings: Record<string, unknown> = {};
export const textDocuments: { uri: Uri; isDirty: boolean }[] = [];

export const workspace = {
  textDocuments,
  openTextDocument: vi.fn(async (uri: Uri) => ({ uri })),
  registerTextDocumentContentProvider: vi.fn(() => ({ dispose: vi.fn() })),
  getConfiguration: vi.fn((_section?: string) => ({ get: <T>(key: string, fallback: T): T => (key in settings ? (settings[key] as T) : fallback) })),
  fs: {
    stat: vi.fn(async (uri: Uri) => {
      if (!files.has(uri.path)) throw new Error(`ENOENT ${uri.path}`);
      return { type: 1 };
    }),
    readFile: vi.fn(async (uri: Uri) => {
      const text = files.get(uri.path);
      if (text === undefined) throw new Error(`ENOENT ${uri.path}`);
      return new TextEncoder().encode(text);
    }),
    writeFile: vi.fn(async (uri: Uri, data: Uint8Array) => {
      files.set(uri.path, new TextDecoder().decode(data));
    }),
  },
};

export const commands = {
  executeCommand: vi.fn(async (..._args: unknown[]) => undefined),
};

export const env = {
  language: 'en',
  clipboard: { writeText: vi.fn(async (_text: string) => undefined) },
};

export const l10n = { t: (msg: string, ...args: unknown[]) => format(msg, args) };

export function resetStub(): void {
  window.terminals.length = 0;
  files.clear();
  for (const k of Object.keys(settings)) delete settings[k];
  textDocuments.length = 0;
  vi.clearAllMocks();
}
