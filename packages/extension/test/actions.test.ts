import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as vscode from 'vscode';
import { files as fsFiles, resetStub, settings, textDocuments as stubDocs, Uri, window, type FakeTerminal } from './vscode-stub.js';
import { applySessionFix, copyPath, installPlugin, openInEditor, pickDevCommand, ProposalProvider, runDev } from '../src/actions.js';

const root = '/work/app';
const files = (map: Record<string, string>) => (path: string) => (path.startsWith(`${root}/`) ? (map[path.slice(root.length + 1)] ?? null) : null);
const executeCalls = () => (vscode.commands.executeCommand as unknown as { mock: { calls: unknown[][] } }).mock.calls;

beforeEach(() => resetStub());

describe('pickDevCommand', () => {
  it('prefers composer dev when composer.json has scripts.dev', () => {
    expect(pickDevCommand(root, files({ 'composer.json': '{"scripts":{"dev":"x"}}', 'package.json': '{"scripts":{"dev":"vp dev"}}' }))).toEqual({ cmd: 'composer dev' });
  });
  it('falls back to npm run dev', () => {
    expect(pickDevCommand(root, files({ 'package.json': '{"scripts":{"dev":"vite"}}' }))).toEqual({ cmd: 'npm run dev' });
  });
  it('returns null without a dev script', () => {
    expect(pickDevCommand(root, files({}))).toBeNull();
  });
  it('ignores composer.json without scripts.dev and broken json', () => {
    expect(pickDevCommand(root, files({ 'composer.json': '{"scripts":{"test":"x"}}', 'package.json': '{"scripts":{"dev":"vite"}}' }))).toEqual({ cmd: 'npm run dev' });
    expect(pickDevCommand(root, files({ 'composer.json': '{oops', 'package.json': 'nope' }))).toBeNull();
  });
});

describe('the repo fixture', () => {
  it('has a dev script, so "Run the project" types npm run dev there', () => {
    const fixture = fileURLToPath(new URL('../../../fixtures/vue-vite', import.meta.url));
    const read = (p: string) => {
      try {
        return readFileSync(p, 'utf8');
      } catch {
        return null;
      }
    };
    expect(pickDevCommand(fixture, read)).toEqual({ cmd: 'npm run dev' });
  });
});

describe('runDev', () => {
  it('creates the "Codeframe: dev" terminal and sends the command once; later calls only show it', () => {
    const read = files({ 'package.json': '{"scripts":{"dev":"vite"}}' });
    runDev(root, read);
    runDev(root, read);
    expect(window.createTerminal).toHaveBeenCalledTimes(1);
    expect(window.createTerminal).toHaveBeenCalledWith(expect.objectContaining({ name: 'Codeframe: dev', cwd: root }));
    expect(window.terminals[0].sendText.mock.calls).toEqual([['npm run dev']]);
    expect(window.terminals[0].show).toHaveBeenCalledTimes(2);
  });
  it('replaces a "Codeframe: dev" terminal whose process already exited', () => {
    const read = files({ 'package.json': '{"scripts":{"dev":"vite"}}' });
    runDev(root, read);
    const old = window.terminals[0] as FakeTerminal & { exitStatus?: { code: number } };
    old.exitStatus = { code: 1 };
    runDev(root, read);
    expect(window.createTerminal).toHaveBeenCalledTimes(2);
    expect(old.dispose).toHaveBeenCalled();
    expect((window.createTerminal.mock.results[1].value as FakeTerminal).sendText.mock.calls).toEqual([['npm run dev']]);
  });
  it('explains when there is no dev script and opens no terminal', () => {
    runDev(root, files({}));
    expect(window.createTerminal).not.toHaveBeenCalled();
    expect(window.showInformationMessage).toHaveBeenCalledWith(expect.stringContaining('dev'));
  });
});

describe('openInEditor / copyPath', () => {
  it('opens the file beside at line and column (1-based in, 0-based out)', async () => {
    await openInEditor(root, { file: 'src/App.vue', line: 12, column: 5 });
    const [doc, opts] = window.showTextDocument.mock.calls[0] as [{ uri: Uri }, { viewColumn: number; selection: vscode.Range }];
    expect(doc.uri.path).toBe('/work/app/src/App.vue');
    expect(opts.viewColumn).toBe(vscode.ViewColumn.Beside);
    expect(opts.selection.start).toMatchObject({ line: 11, character: 4 });
  });
  it('warns (no rejection) when the file cannot be opened', async () => {
    vscode.workspace.openTextDocument.mockRejectedValueOnce(new Error('ENOENT'));
    await expect(openInEditor(root, { file: 'src/Gone.vue', line: 1, column: 1 })).resolves.toBeUndefined();
    expect(window.showWarningMessage).toHaveBeenCalledWith('Codeframe could not open src/Gone.vue.');
    expect(window.showTextDocument).not.toHaveBeenCalled();
  });
  it('refuses paths outside the project', async () => {
    await openInEditor(root, { file: '../../etc/passwd', line: 1, column: 1 });
    expect(window.showTextDocument).not.toHaveBeenCalled();
  });
  it('copies file:line', async () => {
    await copyPath({ file: 'src/App.vue', line: 12 });
    expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('src/App.vue:12');
  });
});

describe('installPlugin', () => {
  const config = "import vue from '@vitejs/plugin-vue';\nexport default {\n  plugins: [vue()],\n};\n";
  const passe = "import { defineConfig, lazyPlugins } from 'vite-plus';\nexport default defineConfig({ plugins: lazyPlugins(() => []) });\n";

  it('falls back to the manual instructions (with Copy) when there is no vite config', async () => {
    window.showInformationMessage.mockResolvedValueOnce('Copy');
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    const [msg] = window.showInformationMessage.mock.calls[0] as [string];
    expect(msg).toContain('npm install -D @codeframe/vite-plugin');
    expect(msg).toContain('codeframe()');
    expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('npm install -D @codeframe/vite-plugin');
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('falls back to the manual instructions for a config it cannot patch (Passe lazyPlugins)', async () => {
    fsFiles.set('/work/app/vite.config.ts', passe);
    await installPlugin(root, new ProposalProvider());
    expect(window.showInformationMessage).toHaveBeenCalledTimes(1);
    expect(executeCalls().some((c) => c[0] === 'vscode.diff')).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
    expect(window.createTerminal).not.toHaveBeenCalled();
  });

  it('says so when the plugin is already in the config', async () => {
    fsFiles.set('/work/app/vite.config.ts', "import codeframe from '@codeframe/vite-plugin';\nexport default { plugins: [codeframe()] };\n");
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    expect(window.showInformationMessage).toHaveBeenCalledTimes(1);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('shows the diff, asks with a modal, writes the config and types the command by lockfile', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    fsFiles.set('/work/app/pnpm-lock.yaml', '');
    const proposals = new ProposalProvider();
    window.showWarningMessage.mockResolvedValueOnce('Install');
    expect(await installPlugin(root, proposals)).toBe(true);
    const diff = executeCalls().find((c) => c[0] === 'vscode.diff')!;
    expect((diff[1] as Uri).path).toBe('/work/app/vite.config.ts');
    expect(proposals.provideTextDocumentContent(diff[2] as never)).toContain('codeframe()');
    const [question, opts] = window.showWarningMessage.mock.calls[0] as [string, { modal: boolean }];
    expect(question).toBe('Install the Codeframe plugin?');
    expect(opts.modal).toBe(true);
    expect(fsFiles.get('/work/app/vite.config.ts')).toContain('plugins: [vue(), codeframe()]');
    const t = window.terminals[0] as FakeTerminal;
    expect(t.name).toBe('Codeframe: install');
    expect(t.show).toHaveBeenCalled();
    expect(t.sendText).toHaveBeenCalledWith('pnpm add -D @codeframe/vite-plugin');
  });

  it('uses the codeframe.pluginSource setting in the import and the command', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    settings.pluginSource = '@acme/cf';
    window.showWarningMessage.mockResolvedValueOnce('Install');
    await installPlugin(root, new ProposalProvider());
    expect(fsFiles.get('/work/app/vite.config.ts')).toContain("from '@acme/cf'");
    expect((window.terminals[0] as FakeTerminal).sendText).toHaveBeenCalledWith('npm install -D @acme/cf');
  });

  it('ignores a plugin source that is not a package name (it would reach a terminal)', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    settings.pluginSource = 'x; rm -rf /';
    window.showWarningMessage.mockResolvedValueOnce(undefined).mockResolvedValueOnce('Install'); // the first is the invalid-setting notice
    await installPlugin(root, new ProposalProvider());
    expect((window.terminals[0] as FakeTerminal).sendText).toHaveBeenCalledWith('npm install -D @codeframe/vite-plugin');
  });

  it('ignores a plugin source that looks like a flag', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    settings.pluginSource = '--global';
    window.showWarningMessage.mockResolvedValueOnce(undefined).mockResolvedValueOnce('Install');
    await installPlugin(root, new ProposalProvider());
    expect((window.terminals[0] as FakeTerminal).sendText).toHaveBeenCalledWith('npm install -D @codeframe/vite-plugin');
  });

  it('does not run the install when the config cannot be written', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    window.showWarningMessage.mockResolvedValueOnce('Install');
    (vscode.workspace.fs.writeFile as unknown as { mockRejectedValueOnce(e: Error): void }).mockRejectedValueOnce(new Error('EACCES'));
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    expect(window.createTerminal).not.toHaveBeenCalled();
    expect(window.showErrorMessage).toHaveBeenCalled();
  });

  it('writes nothing and runs nothing when cancelled', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
    expect(window.createTerminal).not.toHaveBeenCalled();
  });

  it('refuses while the config has unsaved changes in the editor', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    stubDocs.push({ uri: Uri.file('/work/app/vite.config.ts'), isDirty: true });
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    expect(window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('unsaved'));
    expect(executeCalls().some((c) => c[0] === 'vscode.diff')).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('writes nothing when the config changed while the diff was open', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    window.showWarningMessage.mockImplementationOnce(async () => {
      fsFiles.set('/work/app/vite.config.ts', 'export default {};\n');
      return 'Install';
    });
    expect(await installPlugin(root, new ProposalProvider())).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('never types into a busy install terminal: it opens a new one', async () => {
    fsFiles.set('/work/app/vite.config.ts', config);
    const busy = window.createTerminal({ name: 'Codeframe: install' }) as unknown as FakeTerminal;
    window.showWarningMessage.mockResolvedValueOnce('Install');
    await installPlugin(root, new ProposalProvider());
    expect(busy.sendText).not.toHaveBeenCalled();
    expect(window.terminals[window.terminals.length - 1]!.sendText).toHaveBeenCalledWith('npm install -D @codeframe/vite-plugin');
  });
});

describe('applySessionFix', () => {
  const env = 'APP_NAME=x\nSESSION_SAME_SITE=lax\n';
  const fixed = 'APP_NAME=x\nSESSION_SAME_SITE=none\nSESSION_SECURE_COOKIE=true\n';
  const untracked = async () => false;
  const secure = 'http://localhost:8000';

  it('refuses when the app is not in a secure context (http on a non-localhost host)', async () => {
    fsFiles.set('/work/app/.env', env);
    expect(await applySessionFix(root, new ProposalProvider(), untracked, 'http://passeweb.test:8000')).toBe(false);
    expect(window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('https'));
    expect(executeCalls().some((c) => c[0] === 'vscode.diff')).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('refuses while .env is open with unsaved changes', async () => {
    fsFiles.set('/work/app/.env', env);
    stubDocs.push({ uri: Uri.file('/work/app/.env'), isDirty: true });
    expect(await applySessionFix(root, new ProposalProvider(), untracked, secure)).toBe(false);
    expect(window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('unsaved'));
    expect(executeCalls().some((c) => c[0] === 'vscode.diff')).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('goes on when .env is open but saved', async () => {
    fsFiles.set('/work/app/.env', env);
    stubDocs.push({ uri: Uri.file('/work/app/.env'), isDirty: false });
    window.showWarningMessage.mockResolvedValueOnce('Apply');
    expect(await applySessionFix(root, new ProposalProvider(), untracked, secure)).toBe(true);
  });

  it('refuses a .env tracked by git, before any diff or question', async () => {
    fsFiles.set('/work/app/.env', env);
    const isTracked = vi.fn(async () => true);
    expect(await applySessionFix(root, new ProposalProvider(), isTracked, secure)).toBe(false);
    expect(isTracked).toHaveBeenCalledWith(root, '.env');
    expect(window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('tracked by git'));
    expect(executeCalls().some((c) => c[0] === 'vscode.diff')).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });

  it('shows the diff, asks with a modal and writes only .env on confirm', async () => {
    fsFiles.set('/work/app/.env', env);
    const proposals = new ProposalProvider();
    window.showWarningMessage.mockResolvedValueOnce('Apply');
    expect(await applySessionFix(root, proposals, untracked, secure)).toBe(true);
    const diff = executeCalls().find((c) => c[0] === 'vscode.diff')!;
    expect((diff[1] as Uri).path).toBe('/work/app/.env');
    expect(proposals.provideTextDocumentContent(diff[2] as never)).toBe(fixed);
    const [question, opts] = window.showWarningMessage.mock.calls[0] as [string, { modal: boolean }];
    expect(question).toBe('Apply local session fix?');
    expect(opts.modal).toBe(true);
    expect(fsFiles.get('/work/app/.env')).toBe(fixed);
    expect(vscode.workspace.fs.writeFile).toHaveBeenCalledTimes(1);
  });
  it('writes nothing when cancelled', async () => {
    fsFiles.set('/work/app/.env', env);
    expect(await applySessionFix(root, new ProposalProvider(), untracked, secure)).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
    expect(fsFiles.get('/work/app/.env')).toBe(env);
  });
  it('writes nothing when .env changed while the diff was open', async () => {
    fsFiles.set('/work/app/.env', env);
    window.showWarningMessage.mockImplementationOnce(async () => {
      fsFiles.set('/work/app/.env', 'APP_NAME=changed\n');
      return 'Apply';
    });
    expect(await applySessionFix(root, new ProposalProvider(), untracked, secure)).toBe(false);
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
  it('explains when there is no .env', async () => {
    expect(await applySessionFix(root, new ProposalProvider(), untracked, secure)).toBe(false);
    expect(window.showWarningMessage).not.toHaveBeenCalled();
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
});
