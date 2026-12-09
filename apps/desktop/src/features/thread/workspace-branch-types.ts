export interface ProjectGitState {
  readonly isGit: boolean;
  readonly branch: string | null;
  readonly dirty?: boolean | undefined;
}

export interface BranchItem {
  readonly name: string;
  readonly isCurrent?: boolean | undefined;
  readonly occupiedSlotId?: string | null | undefined;
}

export interface CleanWorktreeRequest {
  readonly slotId: string;
  readonly force: boolean;
  readonly deleteMergedBranch: boolean;
}
