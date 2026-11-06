import { parseRuntimeInfo, type RuntimeInfo } from '@codeframe/core';
import { checkSessionCookie } from '@codeframe/adapter-laravel-inertia';

export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export type ProbeDeps = {
  readFile: (path: string) => Promise<string>;
  isPidAlive: (pid: number) => boolean;
  fetch: FetchLike;
};

export type ProbeResult = {
  runtime: RuntimeInfo | null;
  pidAlive: boolean;
  vitePing: { ok: boolean; version?: string };
  app: { ok: boolean; status?: number; frameBlocked: boolean };
  session?: { ok: boolean };
};

const TIMEOUT_MS = 1500;

function joinPath(root: string, rel: string): string {
  return `${root.replace(/[\\/]+$/, '')}/${rel}`;
}

export async function probe(root: string, deps: ProbeDeps): Promise<ProbeResult> {
  const stopped: ProbeResult = {
    runtime: null,
    pidAlive: false,
    vitePing: { ok: false },
    app: { ok: false, frameBlocked: false },
  };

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
    const r = await deps.fetch(`${runtime.viteUrl}/__codeframe/ping`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return { ok: false };
    const body = (await r.json()) as { version?: unknown } | null;
    return typeof body?.version === 'string' ? { ok: true, version: body.version } : { ok: true };
  } catch {
    return { ok: false };
  }
}

async function checkApp(runtime: RuntimeInfo, deps: ProbeDeps): Promise<ProbeResult['app']> {
  try {
    const r = await deps.fetch(runtime.appUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const xfo = r.headers.get('x-frame-options');
    const csp = r.headers.get('content-security-policy') ?? '';
    const frameBlocked = !!xfo || /frame-ancestors/i.test(csp);
    return { ok: r.ok, status: r.status, frameBlocked };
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
