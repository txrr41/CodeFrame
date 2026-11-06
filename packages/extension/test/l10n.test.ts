import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const here = (p: string) => new URL(p, import.meta.url);
const bundle = JSON.parse(readFileSync(here('../l10n/bundle.l10n.pt-br.json'), 'utf8')) as Record<string, string>;
const nlsEn = JSON.parse(readFileSync(here('../package.nls.json'), 'utf8')) as Record<string, string>;
const nlsPt = JSON.parse(readFileSync(here('../package.nls.pt-br.json'), 'utf8')) as Record<string, string>;

/** Every literal passed to `vscode.l10n.t('...')` in src. */
function sourceStrings(): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(here('../src/'))) {
    const src = readFileSync(here(`../src/${f}`), 'utf8');
    for (const m of src.matchAll(/l10n\.t\(\s*'((?:[^'\\]|\\.)*)'/g)) out.add(m[1].replace(/\\(.)/g, '$1'));
  }
  return [...out];
}

describe('l10n', () => {
  it('has a pt-br translation for every string the extension shows', () => {
    const strings = sourceStrings();
    expect(strings.length).toBeGreaterThan(10);
    expect(strings.filter((s) => !(s in bundle))).toEqual([]);
  });
  it('keeps placeholders in the translations', () => {
    for (const [en, pt] of Object.entries(bundle)) expect(pt.match(/\{\d+\}/g) ?? []).toEqual(en.match(/\{\d+\}/g) ?? []);
  });
  it('localizes the command title', () => {
    expect(nlsEn['codeframe.open.title']).toBe('Codeframe: Open Canvas');
    expect(Object.keys(nlsPt).sort()).toEqual(Object.keys(nlsEn).sort());
  });
});
