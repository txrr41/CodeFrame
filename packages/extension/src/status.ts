import type { StatusItem } from '@codeframe/core';
import type { GitState } from './git-status.js';
import type { ProbeResult } from './runtime-service.js';

const major = (v: string) => v.split('.')[0];

function item(id: StatusItem['id'], level: StatusItem['level'], state: string, action?: StatusItem['action']): StatusItem {
  const i: StatusItem = { id, level, labelKey: `status.${id}`, detailKey: `status.${id}.${state}` };
  if (action) i.action = action;
  return i;
}

export function computeStatus(p: ProbeResult, git: GitState, extVersion: string): StatusItem[] {
  const items: StatusItem[] = [];
  const running = !!p.runtime && p.pidAlive && p.vitePing.ok;

  if (p.runtime?.framework === 'laravel-inertia') {
    if (!p.app.ok) items.push(item('app', 'error', 'unreachable', 'runDev'));
    else if ((p.app.status ?? 0) >= 500) items.push(item('app', 'warn', 'serverError'));
    else if (p.app.frameBlocked) items.push(item('app', 'error', 'frameBlocked'));
    else if (p.session && !p.session.ok) items.push(item('app', 'warn', 'session', 'applySessionFix'));
    else items.push(item('app', 'ok', 'ok'));
    items.push(running ? item('vite', 'ok', 'ok') : item('vite', 'error', 'stopped', 'runDev'));
  } else if (!running) {
    items.push(item('system', 'error', 'stopped', 'runDev'));
  } else if (!p.app.ok) {
    items.push(item('system', 'error', 'appUnreachable', 'runDev'));
  } else if (p.app.frameBlocked) {
    items.push(item('system', 'error', 'frameBlocked'));
  } else if ((p.app.status ?? 0) >= 500) {
    items.push(item('system', 'warn', 'serverError'));
  } else {
    items.push(item('system', 'ok', 'ok'));
  }

  if (!p.pluginDeclared) items.push(item('plugin', 'error', 'missing', 'installPlugin'));
  else if (!p.runtime || !running) items.push(item('plugin', 'off', 'unknown'));
  else if (major(p.runtime.pluginVersion) !== major(extVersion)) items.push(item('plugin', 'warn', 'mismatch', 'installPlugin'));
  else items.push(item('plugin', 'ok', 'ok'));

  items.push(
    git.kind === 'conflict'
      ? item('git', 'error', 'conflict')
      : git.kind === 'none'
        ? item('git', 'off', 'none')
        : item('git', 'ok', git.kind),
  );
  return items;
}
