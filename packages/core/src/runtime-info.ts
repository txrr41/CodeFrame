export type RuntimeInfo = {
  viteUrl: string;
  appUrl: string;
  pid: number;
  pluginVersion: string;
  framework: 'vue-vite' | 'laravel-inertia';
  token: string;
};

export function parseRuntimeInfo(json: unknown): RuntimeInfo | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  if (
    typeof o.viteUrl !== 'string' ||
    typeof o.appUrl !== 'string' ||
    typeof o.pid !== 'number' ||
    typeof o.pluginVersion !== 'string' ||
    (o.framework !== 'vue-vite' && o.framework !== 'laravel-inertia') ||
    typeof o.token !== 'string'
  ) {
    return null;
  }
  return {
    viteUrl: o.viteUrl,
    appUrl: o.appUrl,
    pid: o.pid,
    pluginVersion: o.pluginVersion,
    framework: o.framework,
    token: o.token,
  };
}
