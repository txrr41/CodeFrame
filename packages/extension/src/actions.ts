import * as vscode from 'vscode';
import { isSecureAppUrl, proposeSessionFix } from '@codeframe/adapter-laravel-inertia';
import { resolveInside } from './helpers.js';

/** Reads a file synchronously; null when it does not exist or cannot be read. */
export type ReadFile = (path: string) => string | null;

export const DEV_TERMINAL = 'Codeframe: dev';
export const PLUGIN_INSTALL_CMD = 'npm install -D @codeframe/vite-plugin';
export const PROPOSAL_SCHEME = 'codeframe-proposal';

const join = (root: string, name: string) => `${root.replace(/[\\/]+$/, '')}/${name}`;

function hasDevScript(text: string | null): boolean {
  if (text === null) return false;
  try {
    const json = JSON.parse(text) as { scripts?: Record<string, unknown> } | null;
    return typeof json?.scripts?.dev === 'string';
  } catch {
    return false;
  }
}

/** `composer dev` when composer.json has `scripts.dev`; else `npm run dev` when package.json has it; else null. */
export function pickDevCommand(root: string, read: ReadFile): { cmd: string } | null {
  if (hasDevScript(read(join(root, 'composer.json')))) return { cmd: 'composer dev' };
  if (hasDevScript(read(join(root, 'package.json')))) return { cmd: 'npm run dev' };
  return null;
}

/** Codeframe never starts the server itself: it only types the command in the "Codeframe: dev" terminal. */
export function runDev(root: string, read: ReadFile): void {
  const pick = pickDevCommand(root, read);
  if (!pick) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('No dev script found. Add a "dev" script to package.json (or composer.json) and start the project yourself.'),
    );
    return;
  }
  const existing = vscode.window.terminals.find((t) => t.name === DEV_TERMINAL);
  if (existing && existing.exitStatus === undefined) {
    // It may already be running the dev server: never type into it again, just bring it up.
    existing.show(true);
    return;
  }
  existing?.dispose();
  const terminal = vscode.window.createTerminal({ name: DEV_TERMINAL, cwd: root });
  terminal.show(true);
  terminal.sendText(pick.cmd);
}

export async function openInEditor(root: string, entry: { file: string; line: number; column: number }): Promise<void> {
  const path = resolveInside(root, entry.file);
  if (!path) {
    void vscode.window.showWarningMessage(vscode.l10n.t('Codeframe only opens files inside the project.'));
    return;
  }
  const pos = new vscode.Position(Math.max(0, entry.line - 1), Math.max(0, (entry.column || 1) - 1));
  try {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, selection: new vscode.Selection(pos, pos) });
  } catch {
    void vscode.window.showWarningMessage(vscode.l10n.t('Codeframe could not open {0}.', entry.file));
  }
}

export async function copyPath(entry: { file: string; line: number }): Promise<void> {
  await vscode.env.clipboard.writeText(`${entry.file}:${entry.line}`);
}

/** Phase 1: never touches the project. Explains the manual install and offers to copy the command. */
export async function installPlugin(): Promise<void> {
  const copy = vscode.l10n.t('Copy');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Install the Codeframe Vite plugin: run "{0}", then import codeframe from "@codeframe/vite-plugin" and add codeframe() to the plugins in vite.config.', PLUGIN_INSTALL_CMD),
    copy,
  );
  if (choice === copy) await vscode.env.clipboard.writeText(PLUGIN_INSTALL_CMD);
}

export function openSettings(): void {
  void vscode.commands.executeCommand('workbench.action.openSettings', 'codeframe');
}

/** Read-only virtual documents holding proposals (shown in `vscode.diff`, never saved). */
export class ProposalProvider implements vscode.TextDocumentContentProvider {
  private docs = new Map<string, string>();
  private seq = 0;

  add(name: string, text: string): vscode.Uri {
    const uri = vscode.Uri.from({ scheme: PROPOSAL_SCHEME, path: `/${name}`, query: String(++this.seq) });
    this.docs.set(uri.toString(), text);
    return uri;
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.docs.get(uri.toString()) ?? '';
  }
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

async function readText(uri: vscode.Uri): Promise<string | null> {
  try {
    return decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return null;
  }
}

/** True when `file` (relative to `root`) is tracked by git. */
export type IsTracked = (root: string, file: string) => Promise<boolean>;

/** Same file path, case-insensitive on Windows. */
export const samePath = (a: string, b: string) => {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
};

/**
 * Shows the diff between the real `.env` and the proposal, then asks with a modal.
 * Writes only `.env` (never `.env.production`), never when git tracks it, only on confirm,
 * and only if `.env` did not change meanwhile. Refuses when the app is not in a secure context
 * (`appUrl` neither https nor localhost: the secure cookie would break the login) and while
 * `.env` has unsaved changes in an editor.
 */
export async function applySessionFix(root: string, proposals: ProposalProvider, isTracked: IsTracked, appUrl: string | null): Promise<boolean> {
  if (!appUrl || !isSecureAppUrl(appUrl)) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('The session fix needs the app on https (for example a "secure" site in Herd) or on localhost; on {0} it would break the login. Nothing was changed.', appUrl ?? 'APP_URL'),
    );
    return false;
  }
  const envUri = vscode.Uri.file(join(root, '.env'));
  if (vscode.workspace.textDocuments.some((d) => d.isDirty && samePath(d.uri.fsPath, envUri.fsPath))) {
    void vscode.window.showWarningMessage(vscode.l10n.t('.env has unsaved changes in the editor. Save or revert them, then review the session fix again.'));
    return false;
  }
  const current = await readText(envUri);
  if (current === null) {
    void vscode.window.showInformationMessage(vscode.l10n.t('No .env file found in the project.'));
    return false;
  }
  if (await isTracked(root, '.env')) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('.env is tracked by git, so Codeframe will not change it. Set SESSION_SAME_SITE=none and SESSION_SECURE_COOKIE=true yourself in a local, untracked file.'),
    );
    return false;
  }
  const proposal = proposeSessionFix(current);
  if (proposal === current) {
    void vscode.window.showInformationMessage(vscode.l10n.t('The local session settings are already adjusted.'));
    return false;
  }
  const proposalUri = proposals.add('.env (Codeframe)', proposal);
  await vscode.commands.executeCommand('vscode.diff', envUri, proposalUri, vscode.l10n.t('.env ↔ local session fix (Codeframe)'));

  const apply = vscode.l10n.t('Apply');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Apply local session fix?'),
    {
      modal: true,
      detail: vscode.l10n.t('Sets SESSION_SAME_SITE=none and SESSION_SECURE_COOKIE=true in .env so the login works inside the canvas. Only this local .env is changed.'),
    },
    apply,
  );
  if (choice !== apply) return false;

  if ((await readText(envUri)) !== current) {
    void vscode.window.showWarningMessage(vscode.l10n.t('.env changed while the diff was open. Nothing was written; try again.'));
    return false;
  }
  await vscode.workspace.fs.writeFile(envUri, new TextEncoder().encode(proposal));
  return true;
}
