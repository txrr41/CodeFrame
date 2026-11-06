import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { ExtToWebview, RuntimeInfo, SourceEntry } from '@codeframe/core';
import * as actions from './actions.js';
import { buildCsp, debounce, frameOrigins, normalizeLocale, parseWebviewMessage, renderWebviewHtml, resolveInside } from './helpers.js';
import { readSnippet, SourceIndex } from './source-index.js';
import type { ExtState, StateService } from './state.js';

export type PanelDeps = {
  extensionUri: vscode.Uri;
  root: string;
  state: StateService;
  proposals: actions.ProposalProvider;
  readSync: actions.ReadFile;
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

    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((raw) => void this.onMessage(raw)),
      this.panel.onDidChangeViewState(() => this.syncPolling()),
      this.panel.onDidDispose(() => this.dispose()),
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
    if (!msg) return;
    const { root } = this.deps;
    switch (msg.type) {
      case 'ready':
        this.post({ type: 'setLocale', locale: normalizeLocale(vscode.env.language) });
        await this.sendState();
        await this.sendMap();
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
        return actions.installPlugin();
      case 'applySessionFix':
        if (await actions.applySessionFix(root, this.deps.proposals)) void this.deps.state.refresh();
        return;
      case 'openSettings':
        return actions.openSettings();
      case 'setLocale':
        return;
    }
  }

  private async sendSnippet(id: string): Promise<void> {
    let entry = this.index.get(id);
    if (!entry) {
      await this.index.refresh().catch(() => undefined);
      entry = this.index.get(id);
    }
    const path = entry ? resolveInside(this.deps.root, entry.file) : null;
    if (!entry || !path) {
      void vscode.window.showWarningMessage(vscode.l10n.t('Codeframe could not find the source of this element. Save the file and try again.'));
      return;
    }
    try {
      const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(path)));
      const s = readSnippet(text, entry.line);
      this.post({ type: 'snippet', id, file: entry.file, line: s.highlight, startLine: s.startLine, text: s.lines.join('\n') });
    } catch {
      void vscode.window.showWarningMessage(vscode.l10n.t('Codeframe could not read {0}.', entry.file));
    }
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
