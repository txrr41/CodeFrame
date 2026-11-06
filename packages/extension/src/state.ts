import type { RuntimeInfo, StatusItem } from '@codeframe/core';
import type { GitState } from './git-status.js';
import type { ProbeResult } from './runtime-service.js';
import { computeStatus } from './status.js';

export type ExtState = { items: StatusItem[]; runtime: RuntimeInfo | null };

export type StateDeps = {
  probe: () => Promise<ProbeResult>;
  git: () => Promise<GitState>;
  extVersion: string;
};

/** Probes the project and keeps the last status. Listeners hear only real changes. No `vscode` here. */
export class StateService {
  current: ExtState | null = null;
  private listeners = new Set<(s: ExtState) => void>();
  private inFlight: Promise<ExtState> | null = null;
  private lastJson = '';

  constructor(private readonly deps: StateDeps) {}

  onChange(listener: (s: ExtState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  refresh(): Promise<ExtState> {
    this.inFlight ??= this.run().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async run(): Promise<ExtState> {
    const [p, git] = await Promise.all([this.deps.probe(), this.deps.git()]);
    const next: ExtState = { items: computeStatus(p, git, this.deps.extVersion), runtime: p.runtime };
    const json = JSON.stringify(next);
    this.current = next;
    if (json !== this.lastJson) {
      this.lastJson = json;
      for (const l of [...this.listeners]) l(next);
    }
    return next;
  }
}
