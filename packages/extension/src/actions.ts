import * as vscode from 'vscode';
import { isSecureAppUrl, proposeSessionFix } from '@codeframe/adapter-laravel-inertia';
import { resolveInside } from './helpers.js';
import { DEFAULT_PLUGIN_SOURCE, installCommand, proposeViteConfig, VITE_CONFIG_NAMES } from './install-plugin.js';

/** Reads a file synchronously; null when it does not exist or cannot be read. */
export type ReadFile = (path: string) => string | null;

export const DEV_TERMINAL = 'Codeframe: dev';
export const INSTALL_TERMINAL = 'Codeframe: install';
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

/** Manual instructions: what the automatic install falls back to when it cannot patch the config. */
async function explainManualInstall(command: string): Promise<void> {
  const copy = vscode.l10n.t('Copy');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Install the Codeframe Vite plugin: run "{0}", then import codeframe from "@codeframe/vite-plugin" and add codeframe() to the plugins in vite.config.', command),
    copy,
  );
  if (choice === copy) await vscode.env.clipboard.writeText(command);
}

/** An npm package name (optionally scoped): it ends up in source code and in a terminal, so nothing else is accepted. */
const PACKAGE_NAME = /^(@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*$/;

function configuredPluginSource(): string {
  const value = vscode.workspace.getConfiguration('codeframe').get<string>('pluginSource', DEFAULT_PLUGIN_SOURCE).trim();
  if (PACKAGE_NAME.test(value)) return value;
  void vscode.window.showWarningMessage(vscode.l10n.t('codeframe.pluginSource is not a valid package name; using {0}.', DEFAULT_PLUGIN_SOURCE));
  return DEFAULT_PLUGIN_SOURCE;
}

const exists = async (uri: vscode.Uri) => {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
};

/** Always a terminal of its own: a previous install may still be running in the old one, and nothing is typed into a busy terminal. */
function runInstall(root: string, command: string): void {
  for (const old of vscode.window.terminals) if (old.name === INSTALL_TERMINAL && old.exitStatus !== undefined) old.dispose();
  const terminal = vscode.window.createTerminal({ name: INSTALL_TERMINAL, cwd: root });
  terminal.show(true);
  terminal.sendText(command);
}

/**
 * Adds the Vite plugin to the project: diff of vite.config.* with the proposal, a modal question, then it writes the
 * config and types the install command (by lockfile) in the "Codeframe: install" terminal, visible. Never silent,
 * never when the config has unsaved changes, and any config it cannot patch safely gets the manual instructions.
 */
export async function installPlugin(root: string, proposals: ProposalProvider): Promise<boolean> {
  const pluginSource = configuredPluginSource();
  const manual = `npm install -D ${pluginSource}`;
  let target: vscode.Uri | null = null;
  let current: string | null = null;
  for (const name of VITE_CONFIG_NAMES) {
    const path = resolveInside(root, name);
    if (!path) continue;
    const uri = vscode.Uri.file(path);
    const text = await readText(uri);
    if (text !== null) {
      target = uri;
      current = text;
      break;
    }
  }
  if (!target || current === null) {
    await explainManualInstall(manual);
    return false;
  }
  const proposal = proposeViteConfig(current, pluginSource);
  if (!proposal.ok) {
    if (proposal.reason === 'alreadyInstalled') void vscode.window.showInformationMessage(vscode.l10n.t('The Codeframe plugin is already in your Vite config.'));
    else await explainManualInstall(manual);
    return false;
  }
  const file = target;
  const fileName = file.path.slice(target.path.lastIndexOf('/') + 1);
  if (vscode.workspace.textDocuments.some((d) => d.isDirty && samePath(d.uri.fsPath, file.fsPath))) {
    void vscode.window.showWarningMessage(vscode.l10n.t('{0} has unsaved changes in the editor. Save or revert them, then install the plugin again.', fileName));
    return false;
  }
  const found = new Set<string>();
  for (const name of ['pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'package-lock.json']) if (await exists(vscode.Uri.file(join(root, name)))) found.add(name);
  const command = installCommand((n) => found.has(n), pluginSource);

  const proposalUri = proposals.add(`${fileName} (Codeframe)`, proposal.text);
  await vscode.commands.executeCommand('vscode.diff', target, proposalUri, vscode.l10n.t('{0} ↔ with the Codeframe plugin', fileName));
  const install = vscode.l10n.t('Install');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Install the Codeframe plugin?'),
    { modal: true, detail: vscode.l10n.t('Adds codeframe() to the plugins in {0} and runs "{1}" in a terminal you can see.', fileName, command) },
    install,
  );
  if (choice !== install) return false;

  if ((await readText(target)) !== current) {
    void vscode.window.showWarningMessage(vscode.l10n.t('{0} changed while the diff was open. Nothing was written; try again.', fileName));
    return false;
  }
  try {
    await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(proposal.text));
  } catch {
    void vscode.window.showErrorMessage(vscode.l10n.t('Codeframe could not write {0}. The plugin was not installed.', fileName));
    return false;
  }
  runInstall(root, command);
  return true;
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
