import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  STRUCTURE_KINDS,
  STYLE_PROPS,
  type DropSlot,
  type InspectData,
  type StructureOp,
  type EditFailure,
  type EditOp,
  type ExtToWebview,
  type HostToRuntime,
  type PseudoState,
  type RuntimeToHost,
  type StyleProp,
  type WebviewToExt,
} from '../src/index.js';

describe('edit types', () => {
  it('STYLE_PROPS has 45 unique items', () => {
    expect(STYLE_PROPS).toHaveLength(45);
    expect(new Set(STYLE_PROPS).size).toBe(45);
    expect(STYLE_PROPS).toContain('grid-column');
    expect(STYLE_PROPS).toContain('grid-row');
    expect(STYLE_PROPS).toContain('padding-top');
    expect(STYLE_PROPS).toContain('text-align');
  });

  it('every EditOp kind compiles', () => {
    const ops: EditOp[] = [
      { kind: 'setText', id: 'a', text: 'x' },
      { kind: 'setProp', id: 'a', name: 'n', value: null },
      { kind: 'addClass', id: 'a', className: 'c' },
      { kind: 'removeClass', id: 'a', className: 'c' },
      { kind: 'setStyle', id: 'a', property: 'color', value: 'red', state: 'hover' },
      { kind: 'delete', id: 'a' },
      { kind: 'duplicate', id: 'a' },
      { kind: 'unwrap', id: 'a' },
      { kind: 'move', id: 'a', refId: 'b', position: 'before' },
      { kind: 'insert', id: 'a', position: 'inside', node: { type: 'element', tag: 'div', text: null } },
      { kind: 'insert', id: 'a', position: 'after', node: { type: 'component', name: 'VBtn', file: null } },
      { kind: 'wrap', id: 'a', layout: 'grid' },
      { kind: 'removeImport', id: 'a', name: 'Foo' },
    ];
    expect(ops).toHaveLength(13);
    expect(STRUCTURE_KINDS).toHaveLength(7);
    expectTypeOf<StructureOp['kind']>().toEqualTypeOf<(typeof STRUCTURE_KINDS)[number]>();
    expectTypeOf<EditOp['kind']>().toEqualTypeOf<
      | 'setText' | 'setProp' | 'addClass' | 'removeClass' | 'setStyle'
      | 'delete' | 'duplicate' | 'unwrap' | 'move' | 'insert' | 'wrap' | 'removeImport'
    >();
    expectTypeOf<(typeof STYLE_PROPS)[number]>().toEqualTypeOf<StyleProp>();
    expectTypeOf<PseudoState>().toEqualTypeOf<'hover' | 'focus' | 'active'>();
    expectTypeOf<EditFailure>().toEqualTypeOf<
      'stale' | 'notFound' | 'dynamic' | 'unsupported' | 'dirty' | 'outsideRoot' | 'writeFailed'
    >();
  });

  it('protocol unions include the new messages', () => {
    expectTypeOf<{ type: 'cf:inspect'; key: string }>().toExtend<HostToRuntime>();
    expectTypeOf<{ type: 'cf:forceState'; key: string | null; state: PseudoState | null }>().toExtend<HostToRuntime>();
    expectTypeOf<{ type: 'cf:textCommit'; key: string; text: string }>().toExtend<RuntimeToHost>();
    expectTypeOf<{ type: 'undo' }>().toExtend<WebviewToExt>();
    expectTypeOf<{ type: 'edit'; requestId: number; op: EditOp }>().toExtend<WebviewToExt>();
    expectTypeOf<{ type: 'editResult'; requestId: number; ok: false; reason: EditFailure; detail: string | null }>().toExtend<ExtToWebview>();
    expectTypeOf<{ type: 'nodeInfo'; id: string; info: null }>().toExtend<ExtToWebview>();
    expectTypeOf<{ type: 'cf:dragOver'; key: string; slot: DropSlot | null }>().toExtend<RuntimeToHost>();
    expectTypeOf<{ type: 'cf:drop'; key: string; slot: DropSlot }>().toExtend<RuntimeToHost>();
    expectTypeOf<{ type: 'cf:dropSlot'; probe: number; slot: DropSlot | null }>().toExtend<RuntimeToHost>();
    expectTypeOf<{ type: 'cf:key'; key: 'delete' | 'duplicate' | 'moveUp' | 'moveDown' }>().toExtend<RuntimeToHost>();
    expectTypeOf<{ type: 'cf:dropProbe'; probe: number; x: number; y: number; dragKey: string | null }>().toExtend<HostToRuntime>();
    expectTypeOf<{ type: 'editResult'; requestId: number; ok: true; selectId?: string; unusedImport?: string }>().toExtend<ExtToWebview>();
    expectTypeOf<{ type: 'palette'; components: { name: string; file: string }[]; library: 'vuetify' | null }>().toExtend<ExtToWebview>();
    expectTypeOf<InspectData['parent']>().toEqualTypeOf<{ display: string } | null>();
  });
});
