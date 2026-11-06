import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function isLaravelProject(root: string): boolean {
  if (!existsSync(join(root, 'artisan'))) return false;
  try {
    const composer = JSON.parse(readFileSync(join(root, 'composer.json'), 'utf8')) as {
      require?: Record<string, string>;
      'require-dev'?: Record<string, string>;
    };
    return 'laravel/framework' in (composer.require ?? {});
  } catch {
    return false;
  }
}

export function resolveAppUrl(env: Record<string, string | undefined>): string | null {
  const url = env.APP_URL?.trim().replace(/\/+$/, '');
  return url ? url : null;
}
