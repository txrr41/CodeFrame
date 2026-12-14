import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as vscode from 'vscode';
import type { RuntimeInfo, StatusLevel } from '@codeframe/core';
import { PROPOSAL_SCHEME, ProposalProvider, type ReadFile } from './actions.js';
import { isGitTracked, readGitState } from './git-status.js';
import { shallowestDir, worstLevel } from './helpers.js';
import { CodeframePanel } from './panel.js';
import { fetchMap, probe, type FetchLike } from './runtime-service.js';
import { StateService } from './state.js';

const VITE_CONFIG_GLOB = '**/vite.config.{js,ts,mjs,mts,cjs,cts}';

const readSync: ReadFile = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function git(root: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: root, timeout: 5000, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}
const gitStatus = (root: string) => git(root, ['status', '--porcelain']);
const isTracked = (root: string, file: string) => isGitTracked(root, file, git);
const realFetch = fetch as unknown as FetchLike;

/** The project root: folder of the least nested `vite.config.*`, else the first workspace folder. */
async function findRoot(): Promise<string | null> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length) return null;
  const configs = await vscode.workspace.findFiles(VITE_CONFIG_GLOB, '**/node_modules/**', 20);
  return shallowestDir(configs.map((u) => u.fsPath)) ?? folders[0].uri.fsPath;
}

const ICON: Record<StatusLevel, string> = { ok: '$(pass)', warn: '$(warning)', error: '$(error)', off: '$(circle-slash)' };

function levelText(level: StatusLevel): string {
  switch (level) {
    case 'ok':
      return vscode.l10n.t('Codeframe: everything is running');
    case 'warn':
      return vscode.l10n.t('Codeframe: something needs attention');
    case 'error':
      return vscode.l10n.t('Codeframe: something is not working');
    case 'off':
      return vscode.l10n.t('Codeframe: status unknown');
  }
}

function updateStatusBar(item: vscode.StatusBarItem, level: StatusLevel): void {
  item.text = `${ICON[level]} Codeframe`;
  const text = levelText(level);
  item.tooltip = `${text}\n${vscode.l10n.t('Click to open the canvas.')}`;
  item.accessibilityInformation = { label: text, role: 'button' };
  item.backgroundColor =
    level === 'error' ? new vscode.ThemeColor('statusBarItem.errorBackground') : level === 'warn' ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
}

export function activate(context: vscode.ExtensionContext): void {
  const proposals = new ProposalProvider();
  const statusItem = vscode.window.createStatusBarItem('codeframe.status', vscode.StatusBarAlignment.Left, 100);
  statusItem.name = 'Codeframe';
  statusItem.command = 'codeframe.open';
  updateStatusBar(statusItem, 'off');
  statusItem.show();
  context.subscriptions.push(statusItem, vscode.workspace.registerTextDocumentContentProvider(PROPOSAL_SCHEME, proposals));

  const extVersion = String((context.extension.packageJSON as { version?: unknown }).version ?? '0.0.0');

  const services = findRoot().then((root) => {
    if (!root) return null;
    const state = new StateService({
      probe: () => probe(root, { readFile: (p) => readFile(p, 'utf8'), isPidAlive, fetch: realFetch }),
      git: () => readGitState(root, gitStatus),
      extVersion,
    });
    state.onChange((s) => updateStatusBar(statusItem, worstLevel(s.items)));

    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(root), '.codeframe/runtime.json'));
    const refresh = () => void state.refresh();
    context.subscriptions.push(watcher, watcher.onDidCreate(refresh), watcher.onDidChange(refresh), watcher.onDidDelete(refresh));
    refresh();
    return { root, state };
  });

  context.subscriptions.push(
    vscode.commands.registerCommand('codeframe.open', async () => {
      const s = await services;
      if (!s) {
        void vscode.window.showWarningMessage(vscode.l10n.t('Open a folder with a Vite project to use Codeframe.'));
        return;
      }
      CodeframePanel.show({ extensionUri: context.extensionUri, root: s.root, state: s.state, proposals, readSync, isTracked, fetchMap: (runtime: RuntimeInfo) => fetchMap(runtime, realFetch) });
    }),
  );

  // The Codeframe icon in the activity bar: an empty view whose welcome text has the "Open Canvas" button.
  // Clicking the icon also opens (or reveals) the canvas.
  const home = vscode.window.createTreeView('codeframe.home', { treeDataProvider: { getChildren: () => [], getTreeItem: (x: vscode.TreeItem) => x } });
  context.subscriptions.push(
    home,
    home.onDidChangeVisibility((e) => {
      if (e.visible) void vscode.commands.executeCommand('codeframe.open');
    }),
  );
}

export function deactivate(): void {}
