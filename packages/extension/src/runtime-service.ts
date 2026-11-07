import { parseRuntimeInfo, type RuntimeInfo, type SourceEntry } from '@codeframe/core';
import { checkSessionCookie } from '@codeframe/adapter-laravel-inertia';

export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal; redirect?: 'manual' | 'follow' },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  body?: { cancel(): Promise<void> } | null;
}>;

export type ProbeDeps = {
  readFile: (path: string) => Promise<string>;
  isPidAlive: (pid: number) => boolean;
  fetch: FetchLike;
};

export type ProbeResult = {
  runtime: RuntimeInfo | null;
  pidAlive: boolean;
  pluginDeclared: boolean;
  vitePing: { ok: boolean; version?: string };
  app: { ok: boolean; status?: number; frameBlocked: boolean };
  session?: { ok: boolean };
};

const TIMEOUT_MS = 1500;

/** Plugin endpoints live at the server root, whatever path or trailing slash `viteUrl` has. */
export function endpoint(runtime: RuntimeInfo, name: 'ping' | 'map'): string {
  return new URL(`/__codeframe/${name}`, runtime.viteUrl).toString();
}

function joinPath(root: string, rel: string): string {
  return `${root.replace(/[\\/]+$/, '')}/${rel}`;
}

export async function probe(root: string, deps: ProbeDeps): Promise<ProbeResult> {
  const stopped: ProbeResult = {
    runtime: null,
    pidAlive: false,
    pluginDeclared: false,
    vitePing: { ok: false },
    app: { ok: false, frameBlocked: false },
  };

  stopped.pluginDeclared = await readPluginDeclared(root, deps);

  let runtime: RuntimeInfo | null = null;
  try {
    runtime = parseRuntimeInfo(JSON.parse(await deps.readFile(joinPath(root, '.codeframe/runtime.json'))));
  } catch {
    runtime = null;
  }
  if (!runtime) return stopped;

  const pidAlive = deps.isPidAlive(runtime.pid);
  const result: ProbeResult = { ...stopped, runtime, pidAlive };
  if (!pidAlive) return result;

  const [ping, app, session] = await Promise.all([
    pingVite(runtime, deps),
    checkApp(runtime, deps),
    runtime.framework === 'laravel-inertia' ? checkSession(root, deps) : Promise.resolve(undefined),
  ]);
  result.vitePing = ping;
  result.app = app;
  if (session) result.session = session;
  return result;
}

async function pingVite(runtime: RuntimeInfo, deps: ProbeDeps): Promise<ProbeResult['vitePing']> {
  try {
    const r = await deps.fetch(endpoint(runtime, 'ping'), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return { ok: false };
    const body = (await r.json()) as { version?: unknown } | null;
    return typeof body?.version === 'string' ? { ok: true, version: body.version } : { ok: true };
  } catch {
    return { ok: false };
  }
}

async function checkApp(runtime: RuntimeInfo, deps: ProbeDeps): Promise<ProbeResult['app']> {
  try {
    const r = await deps.fetch(runtime.appUrl, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' });
    void r.body?.cancel().catch(() => undefined);
    return { ok: true, status: r.status, frameBlocked: isFrameBlocked(r.headers.get('x-frame-options'), r.headers.get('content-security-policy')) };
  } catch {
    return { ok: false, frameBlocked: false };
  }
}

async function checkSession(root: string, deps: ProbeDeps): Promise<{ ok: boolean } | undefined> {
  try {
    return { ok: checkSessionCookie(await deps.readFile(joinPath(root, '.env'))).ok };
  } catch {
    return undefined;
  }
}

function isFrameBlocked(xfo: string | null, csp: string | null): boolean {
  if (xfo && xfo.trim().toLowerCase() !== 'allowall') return true;
  const directive = (csp ?? '')
    .split(';')
    .map((d) => d.trim())
    .find((d) => /^frame-ancestors(\s|$)/i.test(d));
  if (!directive) return false;
  const sources = directive.split(/\s+/).slice(1);
  return !sources.some((v) => v === '*' || v.toLowerCase() === 'vscode-webview:');
}

async function readPluginDeclared(root: string, deps: ProbeDeps): Promise<boolean> {
  try {
    const pkg = JSON.parse(await deps.readFile(joinPath(root, 'package.json'))) as Record<string, Record<string, unknown> | undefined> | null;
    return !!pkg && ['dependencies', 'devDependencies'].some((k) => typeof pkg[k] === 'object' && pkg[k] !== null && '@codeframe/vite-plugin' in pkg[k]!);
  } catch {
    return false;
  }
}

/** Fetches the source map (`/__codeframe/map`) from the running plugin. */
export async function fetchMap(runtime: RuntimeInfo, fetchFn: FetchLike): Promise<SourceEntry[]> {
  const r = await fetchFn(endpoint(runtime, 'map'), { headers: { 'x-codeframe-token': runtime.token }, signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error(`map ${r.status}`);
  const body: unknown = await r.json();
  if (!Array.isArray(body)) throw new Error('map is not a list');
  return body as SourceEntry[];
}
