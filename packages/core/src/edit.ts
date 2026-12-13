export const STYLE_PROPS = [
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'gap',
  'row-gap',
  'column-gap',
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'display',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column',
  'grid-row',
  'background-color',
  'color',
  'opacity',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-style',
  'border-color',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
] as const;

export type StyleProp = (typeof STYLE_PROPS)[number];

export type PseudoState = 'hover' | 'focus' | 'active';

export type Placement = 'before' | 'after' | 'inside';

export const INSERT_TAGS = ['div', 'section', 'h2', 'p', 'span', 'a', 'button'] as const;
export type InsertTag = (typeof INSERT_TAGS)[number];

/** `file` is relative to the root, like `SourceEntry.file`; null for a global library component (e.g. `v-btn`). */
export type InsertNode =
  | { type: 'element'; tag: InsertTag; text: string | null }
  | { type: 'component'; name: string; file: string | null };

export type WrapLayout = 'flex-row' | 'flex-column' | 'grid';

/** `id` is the id of a `SourceEntry`; `value: null` removes. */
export type EditOp =
  | { kind: 'setText'; id: string; text: string }
  | { kind: 'setProp'; id: string; name: string; value: string | number | boolean | null }
  | { kind: 'addClass' | 'removeClass'; id: string; className: string }
  | { kind: 'setStyle'; id: string; property: StyleProp; value: string | null; state: PseudoState | null }
  | { kind: 'delete' | 'duplicate' | 'unwrap'; id: string }
  | { kind: 'move'; id: string; refId: string; position: Placement }
  /** `id` is the reference element. */
  | { kind: 'insert'; id: string; position: Placement; node: InsertNode }
  | { kind: 'wrap'; id: string; layout: WrapLayout }
  /** `id` is any element of the file; only the file matters. */
  | { kind: 'removeImport'; id: string; name: string };

export const STRUCTURE_KINDS = ['delete', 'duplicate', 'unwrap', 'move', 'insert', 'wrap', 'removeImport'] as const;
export type StructureOp = Extract<EditOp, { kind: (typeof STRUCTURE_KINDS)[number] }>;

export type EditFailure =
  | 'stale'
  | 'notFound'
  | 'dynamic'
  | 'unsupported'
  | 'dirty'
  | 'outsideRoot'
  | 'writeFailed';

export type NodeInfo = {
  tag: string;
  isComponent: boolean;
  /**
   * `elements`: only element, `<slot>` or comment children (no text of its own to replace);
   * `none`: no children at all.
   */
  text: { source: 'static' | 'interpolation' | 'mixed' | 'elements' | 'none'; value: string | null; expression: string | null };
  attrs: { name: string; value: string | null; bound: boolean }[];
  staticClasses: string[];
  dynamicClass: boolean;
  dynamicStyle: boolean;
  inFor: boolean;
  inIf: boolean;
  inSlot: boolean;
};

/** Non-primitive values become `null`. */
export type PropInfo = {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'function' | 'any';
  required: boolean;
  value: string | number | boolean | null;
};

export type InspectData = {
  styles: Record<StyleProp, string>;
  classes: string[];
  text: string | null;
  components: { id: string; name: string; props: PropInfo[] }[];
  /**
   * The component instance whose template holds the element (it need not be its root), with the id of
   * that instance's own use site; null for the app root or without Vue dev internals.
   */
  owner: { id: string; name: string; props: PropInfo[] } | null;
  /** Computed `display` of the element's parent; null without a parent. */
  parent: { display: string } | null;
};

export type HistoryState = {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
};
