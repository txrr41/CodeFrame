import { describe, expect, it } from 'vitest';
import { indentUnit, reindent } from '../src/source-text.js';

describe('source-text', () => {
  it('indentUnit detects tabs', () => expect(indentUnit('<template>\n\t<div>\n\t\t<p/>\n\t</div>\n</template>')).toBe('\t'));
  it('indentUnit detects 4 spaces', () => expect(indentUnit('<template>\n    <div>\n        <p/>\n    </div>\n</template>')).toBe('    '));
  it('indentUnit defaults to 2 spaces', () => expect(indentUnit('<template><p/></template>')).toBe('  '));
  it('reindent swaps the prefix after the first line', () => expect(reindent('<a>\n    <b/>\n  </a>', '  ', '\t')).toBe('<a>\n\t  <b/>\n\t</a>'));
});
