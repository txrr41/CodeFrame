import { describe, expect, it, vi } from 'vitest';
import type { RuntimeInfo } from '@codeframe/core';
import { StateService } from '../src/state.js';
import type { ProbeResult } from '../src/runtime-service.js';

const runtime: RuntimeInfo = { viteUrl: 'http://localhost:5173', appUrl: 'http://localhost:5173', pid: 1, pluginVersion: '0.1.0', framework: 'vue-vite', token: 't' };
const running: ProbeResult = { runtime, pidAlive: true, pluginDeclared: true, vitePing: { ok: true }, app: { ok: true, status: 200, frameBlocked: false } };
const stopped: ProbeResult = { runtime: null, pidAlive: false, pluginDeclared: true, vitePing: { ok: false }, app: { ok: false, frameBlocked: false } };

describe('StateService', () => {
  it('computes items and runtime, and notifies only when something changed', async () => {
    const probe = vi.fn(async () => running);
    const s = new StateService({ probe, git: async () => ({ kind: 'clean' }), extVersion: '0.1.0' });
    const seen = vi.fn();
    s.onChange(seen);
    const first = await s.refresh();
    expect(first.runtime).toEqual(runtime);
    expect(first.items.find((i) => i.id === 'system')?.level).toBe('ok');
    await s.refresh();
    expect(seen).toHaveBeenCalledTimes(1);
    probe.mockResolvedValueOnce(stopped);
    await s.refresh();
    expect(seen).toHaveBeenCalledTimes(2);
    expect(s.current?.runtime).toBeNull();
    expect(s.current?.items.find((i) => i.id === 'system')).toMatchObject({ level: 'error', action: 'runDev' });
  });

  it('shares one probe between concurrent refreshes', async () => {
    const probe = vi.fn(async () => running);
    const s = new StateService({ probe, git: async () => ({ kind: 'none' }), extVersion: '0.1.0' });
    await Promise.all([s.refresh(), s.refresh(), s.refresh()]);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes', async () => {
    const s = new StateService({ probe: async () => running, git: async () => ({ kind: 'clean' }), extVersion: '0.1.0' });
    const seen = vi.fn();
    const off = s.onChange(seen);
    off();
    await s.refresh();
    expect(seen).not.toHaveBeenCalled();
  });
});
