interface ReferenceGroup {
  dir: string;
  label: string;
  scope: string;
  sectionOrder: number;
  intro?: string;
}

export interface ReferenceProject {
  group: string;
  name: string;
  description: string;
  repo: string;
  url: string;
  agentsMd?: boolean;
}

export interface ReferenceManifest {
  version: 1;
  updatedAt: string;
  groups: ReferenceGroup[];
  projects: ReferenceProject[];
}

export interface ReferenceRoots {
  /** Current worktree Reference/ directory (tracked manifest, README, catalog). */
  refRoot: string;
  /** Main repository Reference/ directory (shared third-party git checkouts). */
  sourceRoot: string;
  /** Whether current checkout is a linked worktree sharing sourceRoot with main. */
  isWorktree: boolean;
}

export type ConflictReason =
  | 'not-a-git-repo'
  | 'remote-mismatch'
  | 'status-unavailable'
  | 'dirty-worktree'
  | 'detached-head'
  | 'no-upstream'
  | 'non-fast-forward';

export interface LocalRepoInspection {
  exists: boolean;
  isGitRepo: boolean;
  remoteUrl: string | null;
  normalizedRepo: string | null;
  headSha: string | null;
  branch: string | null;
  dirty: boolean | null;
  hasAgentsMd: boolean;
  conflict: ConflictReason | null;
  conflictDetail: string | null;
}

type ProjectActionStatus =
  | 'ok'
  | 'up-to-date'
  | 'cloned'
  | 'updated'
  | 'registered'
  | 'would-clone'
  | 'would-update'
  | 'would-register'
  | 'missing'
  | 'skipped'
  | 'conflict'
  | 'error';

export interface ProjectActionResult {
  group: string;
  name: string;
  status: ProjectActionStatus;
  detail: string;
  previousSha?: string | null;
  currentSha?: string | null;
  catalogUpdated?: boolean;
}
