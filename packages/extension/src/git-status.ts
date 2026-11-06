export type GitState = { kind: 'clean' | 'dirty' | 'conflict' | 'none' };

/** Runs `git status --porcelain` in `root` and returns its stdout; rejects when git fails. */
export type GitExec = (root: string) => Promise<string>;

const CONFLICT_CODES = new Set(['UU', 'AA', 'DD', 'AU', 'UA', 'DU', 'UD']);

export async function readGitState(root: string, exec: GitExec): Promise<GitState> {
  let out: string;
  try {
    out = await exec(root);
  } catch {
    return { kind: 'none' };
  }
  const lines = out.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) return { kind: 'clean' };
  if (lines.some((l) => CONFLICT_CODES.has(l.slice(0, 2)))) return { kind: 'conflict' };
  return { kind: 'dirty' };
}

/** Runs `git <args>` in `root` and returns its stdout; rejects when git exits with an error. */
export type GitRun = (root: string, args: string[]) => Promise<string>;

/** True when `file` (relative to `root`) is tracked by git. A failing git (untracked, or not a repo) means false. */
export async function isGitTracked(root: string, file: string, run: GitRun): Promise<boolean> {
  try {
    await run(root, ['ls-files', '--error-unmatch', '--', file]);
    return true;
  } catch {
    return false;
  }
}
