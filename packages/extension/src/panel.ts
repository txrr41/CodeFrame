import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { ExtToWebview, NodeInfo, RuntimeInfo, SourceEntry } from '@codeframe/core';
import * as actions from './actions.js';
import { EditService, type EditOutcome, type StepOutcome } from './edit-service.js';
import { buildCsp, createStyleContext, debounce, frameOrigins, malformedEditRequestId, normalizeLocale, parseWebviewMessage, renderWebviewHtml } from './helpers.js';
import { buildPalette } from './palette.js';
import { snippetReply } from './snippet.js';
import { SourceIndex } from './source-index.js';
import type { ExtState, StateService } from './state.js';

export type PanelDeps = {
  extensionUri: vscode.Uri;
  root: string;
  state: StateService;
  proposals: actions.ProposalProvider;
  readSync: actions.ReadFile;
  isTracked: actions.IsTracked;
  fetchMap: (runtime: RuntimeInfo) => Promise<SourceEntry[]>;
};

const PROBE_INTERVAL_MS = 5000;
const MAP_DEBOUNCE_MS = 300;

/** The "Codeframe" canvas tab. One at a time; everything it starts is disposed when it closes. */
export class CodeframePanel {
  static current: CodeframePanel | undefined;

  static show(deps: PanelDeps): CodeframePanel {
    if (CodeframePanel.current) {
      CodeframePanel.current.panel.reveal();
      return CodeframePanel.current;
    }
    CodeframePanel.current = new CodeframePanel(deps);
    return CodeframePanel.current;
  }

  private readonly panel: vscode.WebviewPanel;
  private readonly media: vscode.Uri;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly index: SourceIndex;
  private readonly mapDebounce = debounce(() => void this.sendMap(), MAP_DEBOUNCE_MS);
  private readonly external = new Map<string, string>();
  private readonly edits: EditService;
  /** Strategy read once per panel session (R2: no rule files) until its inputs change; BEM per edited file. */
  private readonly styleContext = createStyleContext(() => {
    const at = (name: string) => `${this.deps.root.replace(/[\\/]+$/, '')}/${name}`;
    return { packageJson: this.deps.readSync(at('package.json')), config: this.deps.readSync(at('codeframe.config.json')) };
  });
  private entries: SourceEntry[] = [];
  private frameKey: string | null = null;
  private interval: ReturnType<typeof setInterval> | undefined;
  private unsubscribe: () => void;
  private disposed = false;

  private constructor(private readonly deps: PanelDeps) {
    this.media = vscode.Uri.joinPath(deps.extensionUri, 'media');
    this.panel = vscode.window.createWebviewPanel('codeframe', 'Codeframe', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [this.media],
    });
    this.index = new SourceIndex(async () => {
      const runtime = deps.state.current?.runtime;
      this.entries = runtime ? await deps.fetchMap(runtime) : [];
      return this.entries;
    });
    this.edits = new EditService({
      root: deps.root,
      entry: (id) => this.index.get(id),
      refreshMap: () => this.index.refresh(),
      readFile: (path) => readDocument(path),
      writeFile: (path, text) => writeDocument(path, text),
      isDirty: (path) => vscode.workspace.textDocuments.some((d) => d.isDirty && actions.samePath(d.uri.fsPath, path)),
      styleContext: (sample) => this.styleContext.get(sample),
      l10n: vscode.l10n,
    });

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((raw) => void this.onMessage(raw)),
      this.panel.onDidChangeViewState(() => this.syncPolling()),
      this.panel.onDidDispose(() => this.dispose()),
      ...this.watchStyleInputs(),
      ...this.watchVueFiles(),
    );
    this.unsubscribe = deps.state.onChange((s) => void this.onState(s));

    void this.render();
    this.syncPolling();
  }

  // ---- state ----

  /** The runtime with `appUrl`/`viteUrl` mapped through `asExternalUri` (Remote/WSL/Codespaces); the token is kept. */
  private async externalRuntime(runtime: RuntimeInfo | null): Promise<RuntimeInfo | null> {
    if (!runtime) return null;
    const map = async (url: string) => {
      const hit = this.external.get(url);
      if (hit) return hit;
      const ext = (await vscode.env.asExternalUri(vscode.Uri.parse(url))).toString(true);
      this.external.set(url, ext);
      return ext;
    };
    return { ...runtime, appUrl: await map(runtime.appUrl), viteUrl: await map(runtime.viteUrl) };
  }

  private async onState(s: ExtState): Promise<void> {
    const runtime = await this.externalRuntime(s.runtime);
    const origins = frameOrigins(runtime ? [runtime.appUrl, runtime.viteUrl] : []);
    // The CSP `frame-src` is fixed per HTML: new origins need a fresh page (it sends `ready` again).
    if (origins.join(' ') !== this.frameKey) return this.render();
    this.post({ type: 'state', items: s.items, runtime });
    if (s.runtime) this.mapDebounce.call();
  }

  private async sendState(): Promise<void> {
    const s = this.deps.state.current ?? (await this.deps.state.refresh());
    this.post({ type: 'state', items: s.items, runtime: await this.externalRuntime(s.runtime) });
  }

  private async sendMap(): Promise<void> {
    if (!this.deps.state.current?.runtime) return;
    try {
      await this.index.refresh();
    } catch {
      return; // Vite not answering yet; the next tree or probe retries.
    }
    this.post({ type: 'map', entries: this.entries });
  }

  private syncPolling(): void {
    if (this.disposed) return;
    if (this.panel.visible && !this.interval) {
      void this.deps.state.refresh();
      this.interval = setInterval(() => void this.deps.state.refresh(), PROBE_INTERVAL_MS);
    } else if (!this.panel.visible && this.interval) {
      clearInterval(this.interval);
      this.interval = undefined;
    }
  }

  // ---- html ----

  private async render(): Promise<void> {
    const runtime = await this.externalRuntime(this.deps.state.current?.runtime ?? null);
    const origins = frameOrigins(runtime ? [runtime.appUrl, runtime.viteUrl] : []);
    if (this.disposed) return;
    this.frameKey = origins.join(' ');
    const webview = this.panel.webview;
    const nonce = randomBytes(16).toString('base64');
    let template: string;
    try {
      template = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(this.media, 'index.html')));
    } catch {
      template = '<!doctype html><html lang="en"><head></head><body><p>Codeframe: media/index.html is missing. Run the extension build.</p></body></html>';
    }
    webview.html = renderWebviewHtml(template, {
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(this.media, 'assets', 'index.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(this.media, 'assets', 'index.css')).toString(),
      nonce,
      csp: buildCsp({ cspSource: webview.cspSource, nonce, frameSources: origins }),
      lang: normalizeLocale(vscode.env.language),
    });
  }

  // ---- messages ----

  private post(msg: ExtToWebview): void {
    if (!this.disposed) void this.panel.webview.postMessage(msg);
  }

  private async onMessage(raw: unknown): Promise<void> {
    const msg = parseWebviewMessage(raw);
    if (!msg) {
      // A malformed edit still gets its answer, so the panel never waits forever for an `editResult`.
      const requestId = malformedEditRequestId(raw);
      if (requestId !== null) {
        this.post({ type: 'editResult', requestId, ok: false, reason: 'unsupported', detail: null });
        this.post({ type: 'history', state: this.edits.historyState() });
      }
      return;
    }
    const { root } = this.deps;
    switch (msg.type) {
      case 'ready':
        this.post({ type: 'setLocale', locale: normalizeLocale(vscode.env.language) });
        await this.sendState();
        this.post({ type: 'history', state: this.edits.historyState() });
        await this.sendMap();
        void this.sendPalette();
        return;
      case 'treeChanged':
        this.mapDebounce.call();
        return;
      case 'requestSnippet':
        return this.sendSnippet(msg.id);
      case 'openInEditor':
        return actions.openInEditor(root, msg);
      case 'copyPath':
        return actions.copyPath(msg);
      case 'runDev':
        return actions.runDev(root, this.deps.readSync);
      case 'installPlugin':
        return void (await actions.installPlugin(root, this.deps.proposals));
      case 'applySessionFix':
        if (await actions.applySessionFix(root, this.deps.proposals, this.deps.isTracked, this.deps.state.current?.runtime?.appUrl ?? null)) void this.deps.state.refresh();
        return;
      case 'openSettings':
        return actions.openSettings();
      case 'edit': {
        // Always answers, so the panel never waits forever for an `editResult`.
        let r: EditOutcome = { ok: false, reason: 'writeFailed', detail: null };
        try {
          r = await this.edits.edit(msg.op);
        } catch (err) {
          r = { ok: false, reason: 'unsupported', detail: String(err) };
        } finally {
          this.post({ type: 'editResult', requestId: msg.requestId, ...r });
          this.post({ type: 'history', state: this.edits.historyState() });
        }
        return;
      }
      case 'describe': {
        let info: NodeInfo | null = null;
        try {
          info = await this.edits.describe(msg.id);
        } catch {
          info = null;
        }
        this.post({ type: 'nodeInfo', id: msg.id, info });
        return;
      }
      case 'undo':
      case 'redo':
        try {
          warnStep(msg.type === 'undo' ? await this.edits.undo() : await this.edits.redo());
        } catch {
          warnStep({ ok: false, reason: 'writeFailed' });
        } finally {
          this.post({ type: 'history', state: this.edits.historyState() });
        }
        return;
      case 'setLocale':
        return;
    }
  }

  /** The cached style context is dropped when `package.json` or `codeframe.config.json` changes. */
  private watchStyleInputs(): vscode.Disposable[] {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(this.deps.root), '{package.json,codeframe.config.json}'));
    const reset = () => this.styleContext.reset();
    return [watcher, watcher.onDidCreate(reset), watcher.onDidChange(reset), watcher.onDidDelete(reset)];
  }

  /** The palette is re-sent (debounced) when a `.vue` file is created, deleted or renamed. */
  private watchVueFiles(): vscode.Disposable[] {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(this.deps.root), '**/*.vue'), false, true, false);
    const resend = debounce(() => void this.sendPalette(), MAP_DEBOUNCE_MS);
    return [watcher, watcher.onDidCreate(() => resend.call()), watcher.onDidDelete(() => resend.call()), { dispose: () => resend.cancel() }];
  }

  private async sendPalette(): Promise<void> {
    try {
      const uris = await vscode.workspace.findFiles(new vscode.RelativePattern(vscode.Uri.file(this.deps.root), '**/*.vue'), '**/{node_modules,dist,.codeframe}/**', 500);
      const pkg = this.deps.readSync(`${this.deps.root.replace(/[\\/]+$/, '')}/package.json`);
      this.post({ type: 'palette', ...buildPalette(this.deps.root, uris.map((u) => u.fsPath), pkg) });
    } catch {
      /* no palette this time; the next change retries */
    }
  }

  /** Always replies (`snippet` or `snippetError`), so "View code" never stays busy. */
  private async sendSnippet(id: string): Promise<void> {
    this.post(
      await snippetReply(id, {
        root: this.deps.root,
        find: (key) => this.index.get(key),
        refresh: () => this.index.refresh(),
        readText: async (path) => new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(path))),
      }),
    );
  }

  // ---- lifecycle ----

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    CodeframePanel.current = undefined;
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    this.mapDebounce.cancel();
    this.unsubscribe();
    for (const d of this.disposables.splice(0)) d.dispose();
  }
}

/**
 * Always the document's text (`openTextDocument`), never raw disk bytes: source, write and history
 * then share the editor's decoding (`files.encoding`) and EOL normalization.
 */
async function readDocument(path: string): Promise<string> {
  return (await vscode.workspace.openTextDocument(vscode.Uri.file(path))).getText();
}

/**
 * Replaces the whole document through a `WorkspaceEdit` (so the editor's own undo works) and saves
 * (so Vite sees it). The user's save participants (format on save...) still run; the text returned is
 * what was actually saved, which the history records. Null when the edit or the save was refused.
 */
async function writeDocument(path: string, text: string): Promise<string | null> {
  const uri = vscode.Uri.file(path);
  const doc = await vscode.workspace.openTextDocument(uri);
  const edit = new vscode.WorkspaceEdit();
  edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text);
  if (!(await vscode.workspace.applyEdit(edit))) return null;
  if (!(await doc.save())) return null;
  return doc.getText();
}

function warnStep(r: StepOutcome): void {
  if (r.ok) return;
  switch (r.reason) {
    case 'stale':
      void vscode.window.showWarningMessage(vscode.l10n.t('The file changed outside Codeframe, so this step can no longer be undone or redone.'));
      return;
    case 'dirty':
      void vscode.window.showWarningMessage(vscode.l10n.t('The file has unsaved changes in the editor. Save or revert them first.'));
      return;
    case 'writeFailed':
      void vscode.window.showWarningMessage(vscode.l10n.t('Codeframe could not write the file.'));
      return;
    case 'empty':
      return;
  }
}
