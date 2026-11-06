import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuntimeInfo } from '@codeframe/core';

export function runtimeFilePath(root: string): string {
  return join(root, '.codeframe', 'runtime.json');
}

export function writeRuntimeFile(root: string, info: RuntimeInfo): void {
  const dir = join(root, '.codeframe');
  mkdirSync(dir, { recursive: true });
  // Keeps everything in this folder out of the user's repo.
  writeFileSync(join(dir, '.gitignore'), '*\n');
  writeFileSync(runtimeFilePath(root), `${JSON.stringify(info, null, 2)}\n`);
}

/** Removes runtime.json only if it still belongs to this server (same token). Never throws. */
export function removeRuntimeFile(root: string, token: string): void {
  const file = runtimeFilePath(root);
  try {
    if (!existsSync(file)) return;
    const current = JSON.parse(readFileSync(file, 'utf8')) as { token?: unknown };
    if (current.token === token) rmSync(file, { force: true });
  } catch {
    // best effort
  }
}
