import { STYLE_PROPS, type InspectData, type PropInfo } from '@codeframe/core';
import { readIds } from './ids.js';

type PropOption = { type?: unknown; required?: boolean } | null | undefined;
type VueType = { name?: string; __name?: string };
type VueInstance = {
  type?: VueType;
  props?: Record<string, unknown>;
  propsOptions?: [Record<string, PropOption>?, ...unknown[]];
  subTree?: { el?: unknown } | null;
  vnode?: { props?: Record<string, unknown> | null } | null;
  parent?: VueInstance | null;
};
type VueElement = Element & { __vueParentComponent?: VueInstance | null };

const TYPE_NAMES: [unknown, PropInfo['type']][] = [
  [String, 'string'],
  [Number, 'number'],
  [Boolean, 'boolean'],
  [Array, 'array'],
  [Object, 'object'],
  [Function, 'function'],
];

function propType(type: unknown): PropInfo['type'] {
  const first = Array.isArray(type) ? (type.length === 1 ? type[0] : undefined) : type;
  return TYPE_NAMES.find(([ctor]) => ctor === first)?.[1] ?? 'any';
}

function propsOf(inst: VueInstance): PropInfo[] {
  const options = inst.propsOptions?.[0] ?? {};
  return Object.keys(options).map((name) => {
    const opt = options[name];
    const v = inst.props?.[name];
    const value = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null;
    return { name, type: propType(opt?.type), required: !!opt?.required, value };
  });
}

/** Vue instances rooted at `el`, keyed by the use-site id each one carries on its vnode. */
function instancesById(el: Element): Map<string, VueInstance> {
  const map = new Map<string, VueInstance>();
  for (let inst = (el as VueElement).__vueParentComponent; inst && inst.subTree?.el === el; inst = inst.parent) {
    for (const k of Object.keys(inst.vnode?.props ?? {})) {
      if (k.startsWith('data-cf-u-')) map.set(k.slice('data-cf-u-'.length), inst);
    }
  }
  return map;
}

/** Computed styles, classes, direct text and the Vue components rooted at the element. */
export function inspect(el: Element): InspectData {
  const cs = el.ownerDocument.defaultView!.getComputedStyle(el);
  const styles = {} as InspectData['styles'];
  for (const p of STYLE_PROPS) styles[p] = cs.getPropertyValue(p);

  const classes = [...el.classList].filter((c) => !c.startsWith('data-cf'));
  const text = [...el.childNodes].every((n) => n.nodeType === 3) ? el.textContent : null;

  const insts = instancesById(el);
  const components: InspectData['components'] = [];
  for (const id of readIds(el).useIds) {
    const inst = insts.get(id);
    if (!inst) continue;
    components.push({ id, name: inst.type?.name ?? inst.type?.__name ?? 'Anonymous', props: propsOf(inst) });
  }
  return { styles, classes, text, components };
}
