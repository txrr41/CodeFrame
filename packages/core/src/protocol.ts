import type { EditFailure, EditOp, HistoryState, InsertNode, InspectData, NodeInfo, Placement, PseudoState } from './edit.js';
import type { SourceEntry } from './ids.js';
import type { RuntimeInfo } from './runtime-info.js';
import type { StatusItem } from './status.js';

export type Mode = 'navigate' | 'edit';

export type Rect = { x: number; y: number; width: number; height: number };

/** `line` is the indicator rectangle in the app viewport pixels. */
export type DropSlot = { refKey: string; position: Placement; line: Rect };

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
  | { type: 'cf:tree'; tree: TreeNode[] }
  /** A Codeframe shortcut pressed while the focus is inside the app (the webview does not see it). */
  | { type: 'cf:key'; key: 'Escape' | 'e' | 'undo' | 'redo' | 'delete' | 'duplicate' | 'moveUp' | 'moveDown' }
  | { type: 'cf:inspected'; key: string; data: InspectData }
  | { type: 'cf:textCommit'; key: string; text: string }
  /** `slot: null`: nothing to drop on under the pointer; the drag goes on. */
  | { type: 'cf:dragOver'; key: string; slot: DropSlot | null }
  /** The drag of `key` ended without a drop (Esc, pointer lost, mode switch). */
  | { type: 'cf:dragCancel'; key: string }
  | { type: 'cf:drop'; key: string; slot: DropSlot }
  | { type: 'cf:dropSlot'; probe: number; slot: DropSlot | null };

/** Host para o runtime. */
export type HostToRuntime =
  | { type: 'cf:hello'; token: string }
  | { type: 'cf:setMode'; mode: Mode }
  | { type: 'cf:selectByKey'; key: string | null }
  | { type: 'cf:clearHover' }
  | { type: 'cf:inspect'; key: string }
  | { type: 'cf:forceState'; key: string | null; state: PseudoState | null }
  /** The last `cf:textCommit` for `key` was not written (cancelled or failed): put the old text back. */
  | { type: 'cf:textRevert'; key: string }
  | { type: 'cf:dropProbe'; probe: number; x: number; y: number; dragKey: string | null }
  /**
   * Shows, in the page, the dragged element (or the palette item) at `slot`: a runtime-owned copy, the original hidden.
   * `slot: null` (no valid place under the pointer): no copy, but a moved element stays lifted (hidden) until the drag ends.
   */
  | { type: 'cf:preview'; source: PreviewSource; slot: PreviewSlot | null }
  /** Ends the preview: now (`keep: false`), or once the page changes after a drop (`keep: true`, at most 2 s). */
  | { type: 'cf:previewEnd'; keep: boolean };

/** What a live drag preview shows: a node of the page being moved, or a palette item (`sampleKey`: a visible instance to copy). */
export type PreviewSource =
  | { kind: 'move'; key: string }
  | { kind: 'insert'; node: InsertNode; label: string; sampleKey: string | null };

/** Where the preview goes, relative to the element of `refKey`. */
export type PreviewSlot = { refKey: string; position: Placement };

/** Webview para a extensão. */
export type WebviewToExt =
  | { type: 'ready' }
  | { type: 'openInEditor'; file: string; line: number; column: number }
  | { type: 'copyPath'; file: string; line: number }
  | { type: 'runDev' }
  | { type: 'installPlugin' }
  | { type: 'openSettings' }
  | { type: 'requestSnippet'; id: string }
  | { type: 'applySessionFix' }
  | { type: 'setLocale'; locale: string }
  /** The runtime sent a new `cf:tree`; the extension refreshes the map (debounced) and replies with `map`. */
  | { type: 'treeChanged' }
  | { type: 'edit'; requestId: number; op: EditOp }
  | { type: 'describe'; id: string }
  | { type: 'undo' }
  | { type: 'redo' };

/** Extensão para a webview. */
export type ExtToWebview =
  | { type: 'state'; items: StatusItem[]; runtime: RuntimeInfo | null }
  | { type: 'map'; entries: SourceEntry[] }
  | { type: 'setLocale'; locale: string }
  /** `text` holds the snippet lines joined by a line feed; its first line is `startLine`; `line` is the one to highlight. */
  | { type: 'snippet'; id: string; file: string; line: number; startLine: number; text: string }
  /** The snippet for `id` could not be produced (unknown element, file outside the project or unreadable). */
  | { type: 'snippetError'; id: string }
  | { type: 'editResult'; requestId: number; ok: true; selectId?: string; unusedImport?: string }
  | { type: 'editResult'; requestId: number; ok: false; reason: EditFailure; detail: string | null }
  | { type: 'nodeInfo'; id: string; info: NodeInfo | null }
  | { type: 'history'; state: HistoryState }
  | { type: 'palette'; components: { name: string; file: string }[]; library: 'vuetify' | null };
