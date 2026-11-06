import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SourceEntry } from '@codeframe/core';

export function createMiddleware(opts: { token: string; version: string; getEntries: () => SourceEntry[] }) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const path = (req.url ?? '').split('?')[0];
    if (req.method !== 'GET' || (path !== '/__codeframe/ping' && path !== '/__codeframe/map')) return next();

    const json = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(body));
    };

    if (path === '/__codeframe/ping') return json(200, { version: opts.version });
    if (req.headers['x-codeframe-token'] !== opts.token) return json(403, { error: 'forbidden' });
    json(200, opts.getEntries());
  };
}
