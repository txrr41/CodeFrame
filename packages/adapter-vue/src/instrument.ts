import { parse } from '@vue/compiler-sfc';
import MagicString from 'magic-string';
import { cfId, normalizeRelPath, type SourceEntry } from '@codeframe/core';

// Subset of the Vue template AST we rely on (NodeTypes.ELEMENT = 1, ATTRIBUTE = 6, DIRECTIVE = 7;
// ElementTypes.COMPONENT = 1, SLOT = 2, TEMPLATE = 3).
interface AstNode {
  type: number;
  tag?: string;
  tagType?: number;
  name?: string;
  props?: AstNode[];
  children?: AstNode[];
  loc: { start: { offset: number } };
}

const ELEMENT = 1;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;
const COMPONENT = 1;
const SLOT = 2;
const TEMPLATE = 3;
/** Attribute with the id of an element. */
export const ELEMENT_ATTR = 'data-cf';
/** Prefix of the valueless attribute that marks a component use site: `data-cf-u-<id>`. */
export const USE_ATTR_PREFIX = 'data-cf-u-';
const IF_DIRECTIVES = new Set(['if', 'else-if', 'else', 'show']);

export function instrumentSfc(
  code: string,
  absFile: string,
  root: string,
): { code: string; entries: SourceEntry[]; map?: ReturnType<MagicString['generateMap']> } | null {
  try {
    const { descriptor, errors } = parse(code, { filename: absFile });
    const template = descriptor.template;
    if (errors.length > 0 || !template || !template.ast) return null;
    if (template.lang && template.lang !== 'html') return null;

    const file = normalizeRelPath(root, absFile);
    const s = new MagicString(code);
    const entries: SourceEntry[] = [];

    const lineStarts = [0];
    for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
    const locate = (offset: number) => {
      let lo = 0;
      let hi = lineStarts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid] <= offset) lo = mid;
        else hi = mid - 1;
      }
      return { line: lo + 1, column: offset - lineStarts[lo] + 1 };
    };

    const walk = (node: AstNode, inFor: boolean, inIf: boolean, inSlot: boolean): void => {
      let childFor = inFor;
      let childIf = inIf;
      let childSlot = inSlot;
      if (node.type === ELEMENT) {
        const props = node.props ?? [];
        const hasFor = props.some((p) => p.type === DIRECTIVE && p.name === 'for');
        const hasIf = props.some((p) => p.type === DIRECTIVE && p.name !== undefined && IF_DIRECTIVES.has(p.name));
        const nodeFor = inFor || hasFor;
        const nodeIf = inIf || hasIf;
        const isComponent = node.tagType === COMPONENT;
        const skip =
          node.tagType === TEMPLATE ||
          node.tagType === SLOT ||
          props.some((p) => p.type === ATTRIBUTE && p.name !== undefined && (p.name === ELEMENT_ATTR || p.name.startsWith(USE_ATTR_PREFIX)));
        if (!skip && node.tag) {
          const offset = node.loc.start.offset;
          const id = cfId(file, offset);
          // Elements carry `data-cf="<id>"`. Component use sites carry a valueless `data-cf-u-<id>`:
          // it falls through to the component's root element without overwriting that element's own
          // `data-cf` or the attributes of other use sites rooted at the same element.
          s.appendLeft(offset + 1 + node.tag.length, isComponent ? ` ${USE_ATTR_PREFIX}${id}` : ` ${ELEMENT_ATTR}="${id}"`);
          entries.push({
            id,
            file,
            ...locate(offset),
            tag: node.tag,
            kind: isComponent ? 'component' : 'element',
            inFor: nodeFor,
            inIf: nodeIf,
            inSlot,
          });
        }
        childFor = nodeFor;
        childIf = nodeIf;
        childSlot = inSlot || node.tagType === COMPONENT;
      }
      for (const child of node.children ?? []) walk(child, childFor, childIf, childSlot);
    };

    for (const child of (template.ast as unknown as AstNode).children ?? []) walk(child, false, false, false);

    return { code: s.toString(), entries, map: s.generateMap({ hires: true, source: absFile }) };
  } catch {
    return null;
  }
}
