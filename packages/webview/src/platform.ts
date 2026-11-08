type NavigatorUAData = { platform?: string };

/** macOS (and iPadOS) use the Command key for the shortcuts; read on each call so tests and hosts can differ. */
export function isMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: NavigatorUAData };
  const platform = nav.userAgentData?.platform || nav.platform || '';
  return /mac|iphone|ipad/i.test(platform);
}

/** The undo/redo shortcut as the platform writes it: `⌘Z`/`⇧⌘Z` on macOS, `Ctrl+Z`/`Ctrl+Shift+Z` elsewhere. */
export function shortcutText(action: 'undo' | 'redo'): string {
  if (isMac()) return action === 'undo' ? '⌘Z' : '⇧⌘Z';
  return action === 'undo' ? 'Ctrl+Z' : 'Ctrl+Shift+Z';
}
