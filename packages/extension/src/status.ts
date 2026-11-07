import type { StatusItem } from '@codeframe/core';
import { isSecureAppUrl } from '@codeframe/adapter-laravel-inertia';
import type { GitState } from './git-status.js';
import type { ProbeResult } from './runtime-service.js';

/** Compatible versions share the major; while the major is 0 (anything may break), the minor too. */
function compatible(a: string, b: string): boolean {
  const [ma, mi] = a.split('.');
  const [mb, nb] = b.split('.');
  return ma === mb && (ma !== '0' || mi === nb);
}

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
    else if (p.session && !p.session.ok) {
      // The fix (secure cookie) only works in a secure context; elsewhere it would break the login.
      items.push(isSecureAppUrl(p.runtime.appUrl) ? item('app', 'warn', 'session', 'applySessionFix') : item('app', 'warn', 'sessionNeedsSecure'));
    } else items.push(item('app', 'ok', 'ok'));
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

  // A live runtime answering the ping proves the plugin is installed (monorepo sub-packages, the
  // repo's own fixture...). package.json is only consulted when nothing is running.
  if (running && p.runtime) {
    items.push(compatible(p.runtime.pluginVersion, extVersion) ? item('plugin', 'ok', 'ok') : item('plugin', 'warn', 'mismatch', 'installPlugin'));
  } else if (!p.pluginDeclared) items.push(item('plugin', 'error', 'missing', 'installPlugin'));
  else items.push(item('plugin', 'off', 'unknown'));

  items.push(
    git.kind === 'conflict'
      ? item('git', 'error', 'conflict')
      : git.kind === 'none'
        ? item('git', 'off', 'none')
        : item('git', 'ok', git.kind),
  );
  return items;
}
