/** FNV-1a 32 bits de `${relPath}:${offset}`, em base36 com 7 caracteres. */
export function cfId(relPath: string, offset: number): string {
  const input = `${relPath}:${offset}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

const WINDOWS_PATH = /^([a-zA-Z]:|\\\\|\/\/)/;

/** Caminho relativo à raiz, com `/` e sem `./`. No Windows a comparação ignora maiúsculas. */
export function normalizeRelPath(root: string, file: string): string {
  const r = root.replace(/\\/g, '/').replace(/\/+$/, '');
  const f = file.replace(/\\/g, '/');
  const caseInsensitive = WINDOWS_PATH.test(root) || WINDOWS_PATH.test(file);
  const a = caseInsensitive ? f.toLowerCase() : f;
  const b = caseInsensitive ? r.toLowerCase() : r;
  let rel = a === b || a.startsWith(b + '/') ? f.slice(r.length) : f;
  rel = rel.replace(/^\/+/, '').replace(/^(\.\/)+/, '');
  return rel;
}

export type SourceEntry = {
  id: string;
  file: string;
  line: number;
  column: number;
  tag: string;
  kind: 'element' | 'component';
  inFor: boolean;
  inIf: boolean;
  inSlot: boolean;
};
