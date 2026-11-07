import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  STYLE_PROPS,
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
  it('STYLE_PROPS has 43 unique items', () => {
    expect(STYLE_PROPS).toHaveLength(43);
    expect(new Set(STYLE_PROPS).size).toBe(43);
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
    ];
    expect(ops).toHaveLength(5);
    expectTypeOf<EditOp['kind']>().toEqualTypeOf<
      'setText' | 'setProp' | 'addClass' | 'removeClass' | 'setStyle'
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
  });
});
