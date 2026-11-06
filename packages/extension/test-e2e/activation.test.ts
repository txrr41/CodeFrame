import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

const tabs = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs);
const isCodeframeTab = (t: vscode.Tab) => t.label === 'Codeframe' && t.input instanceof vscode.TabInputWebview;

/** The tab model reaches the extension host asynchronously, so wait (bounded) for it. */
async function waitFor(check: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return check();
}

describe('Codeframe activation (workspace fixtures/vue-vite)', () => {
  it('activates for a Vite workspace and contributes codeframe.open', async () => {
    const ext = vscode.extensions.all.find((e) => e.packageJSON?.name === 'codeframe');
    assert.ok(ext, 'extension is loaded');
    await ext.activate();
    assert.ok(ext.isActive);
    assert.ok((await vscode.commands.getCommands(true)).includes('codeframe.open'));
  });

  it('opens the "Codeframe" canvas tab, and only one', async () => {
    await vscode.commands.executeCommand('codeframe.open');
    const opened = await waitFor(() => tabs().some(isCodeframeTab));
    assert.equal(opened, true, `tabs: ${JSON.stringify(tabs().map((t) => t.label))}`);
    await vscode.commands.executeCommand('codeframe.open');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(tabs().filter(isCodeframeTab).length, 1);
  });
});
