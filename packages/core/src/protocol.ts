import type { SourceEntry } from './ids.js';
import type { RuntimeInfo } from './runtime-info.js';
import type { StatusItem } from './status.js';

export type Mode = 'navigate' | 'edit';

export type Rect = { x: number; y: number; width: number; height: number };

export type NodeRef = { key: string; ownId?: string; useIds: string[] };

export type TreeNode = {
  key: string;
  ownId?: string;
  useIds: string[];
  children: TreeNode[];
};

/** Runtime (dentro do site) para o host (extensão/webview). */
export type RuntimeToHost =
  | { type: 'cf:ready'; token: string }
  | { type: 'cf:hover'; node: NodeRef | null }
  | { type: 'cf:select'; node: NodeRef | null }
  | { type: 'cf:rect'; key: string; rect: Rect | null }
  | { type: 'cf:tree'; tree: TreeNode[] };

/** Host para o runtime. */
export type HostToRuntime =
  | { type: 'cf:hello'; token: string }
  | { type: 'cf:setMode'; mode: Mode }
  | { type: 'cf:selectByKey'; key: string | null }
  | { type: 'cf:clearHover' };

/** Webview para a extensão. */
export type WebviewToExt =
  | { type: 'ready' }
  | { type: 'openInEditor'; file: string; line: number; column: number }
  | { type: 'copyPath'; file: string; line: number }
  | { type: 'runDev' }
  | { type: 'requestSnippet'; id: string }
  | { type: 'applySessionFix' }
  | { type: 'setLocale'; locale: string };

/** Extensão para a webview. */
export type ExtToWebview =
  | { type: 'state'; items: StatusItem[]; runtime: RuntimeInfo | null }
  | { type: 'map'; entries: SourceEntry[] }
  | { type: 'snippet'; id: string; file: string; line: number; text: string };
