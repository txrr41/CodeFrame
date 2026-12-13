import { describe, expect, it } from 'vitest';
import { elseFollows, indentUnit, reindent, templateAst } from '../src/source-text.js';
import type { AstNode } from '../src/locate.js';

describe('source-text', () => {
  it('indentUnit detects tabs', () => expect(indentUnit('<template>\n\t<div>\n\t\t<p/>\n\t</div>\n</template>')).toBe('\t'));
  it('indentUnit detects 4 spaces', () => expect(indentUnit('<template>\n    <div>\n        <p/>\n    </div>\n</template>')).toBe('    '));
  it('indentUnit defaults to 2 spaces', () => expect(indentUnit('<template><p/></template>')).toBe('  '));
  it('reindent swaps the prefix after the first line', () => expect(reindent('<a>\n    <b/>\n  </a>', '  ', '\t')).toBe('<a>\n\t  <b/>\n\t</a>'));
  describe('elseFollows', () => {
    const src = '<template>\n  <p v-if="a">x</p>\n  <p v-else>y</p>\n  <i>z</i>\n</template>\n';
    const kids = () => templateAst(src)!.children!.filter((c) => c.type === 1);
    it('is true before a v-else, false otherwise', () => {
      expect(elseFollows(src, kids()[0])).toBe(true);
      expect(elseFollows(src, kids()[2])).toBe(false);
    });
    it('is null when the node is not among its parent children', () => {
      const ghost = { ...kids()[0], loc: { ...kids()[0].loc, start: { offset: kids()[0].loc.start.offset + 1 } } } as AstNode;
      expect(elseFollows(src, ghost)).toBeNull();
    });
  });
});
