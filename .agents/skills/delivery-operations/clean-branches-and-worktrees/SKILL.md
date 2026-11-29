---
name: clean-branches-and-worktrees
description: Safely clean local git branches and worktree metadata after feature work lands. Use when the user asks to clean branches, clean worktrees, remove merged `wt/*` branches, remove merged temporary branches, prune stale git worktree references, or do a conservative repository hygiene pass without touching unmerged branches, remote branches, or active worktrees.
---

# Clean Branches and Worktrees

先运行 `pnpm delivery sync --cleanup --dry-run`，获清理授权后才去掉 `--dry-run`。以下手工步骤用于异常排查。


## Overview

Perform a conservative git hygiene pass after work has already been merged. Prefer deleting only merged local branches and invalid worktree references, and fail closed whenever branch state or worktree state is ambiguous.

## Success Standard

- Confirm the main working tree is clean before cleanup begins.
- Delete only local branches that are already merged into the target branch, the active `milestone/<id>` for a slice, or `dev` after milestone closeout.
- Remove only clean worktrees that are explicitly in scope.
- Prune stale git worktree references only when metadata cleanup is in scope.
- Leave unmerged branches, remote branches, and ambiguous worktrees untouched unless the user explicitly asks for riskier cleanup.
- Finish with verification commands that prove the remaining branch and worktree state.

## Scope Decision

Choose the smallest matching cleanup mode:

- `worktree-only`
  Use when the user says `清理 worktree`, `移除工作区`, or wants obsolete worktree directories removed but does not ask for broader branch cleanup.
- `merged-branches-only`
  Use when the user asks to clean merged local branches, especially `feat/issue-*` or other short-lived feature branches.
- `safe-closeout`
  Use when the user wants a conservative repository hygiene pass after merge or push. Combine merged branch cleanup with stale worktree metadata cleanup.

Default to `safe-closeout` only when the request clearly includes both branch cleanup and worktree cleanup. Otherwise choose the narrower mode.

## Safety Rules

- Never remove a running host agent’s worktree.

- Never delete a branch that is not listed by `git branch --merged <target-branch>`.
- Never use `git branch -D` unless the user explicitly asks to force-delete.
- Never delete remote branches by default.
- Never remove a worktree with local modifications, untracked files, or ignored files that must be kept.
- Leave active, locked, or host-managed worktrees to their owners.
- Never remove a worktree when you cannot prove which branch it belongs to.
- Never assume the cleanup target branch. Inspect the current branch and merged base first.
- If the repository is dirty and the dirt is unrelated to cleanup, stop and report it before deleting anything.

## Workflow

### 1. Inspect current state

Run the minimal evidence set first:

```powershell
git status --short --branch
git worktree list
git branch --merged
git branch --no-merged
```

If the cleanup is scoped to a base branch, also run:

```powershell
git branch --merged <target-branch> --list 'feat/issue-*'
git branch --no-merged <target-branch> --list 'feat/issue-*'
```

If worktree metadata cleanup is in scope, preview all candidates:

```bash
git worktree list --porcelain
git worktree prune --dry-run --verbose
```

### 2. Decide what is safe to delete

Apply these filters:

- Local branch is safe to delete only if it is already merged into the target branch.
- Worktree removal requires a clean target. Run `git -C <worktree-path> status --short --branch --ignored` to identify ignored files before removal. Preserve local configuration and evidence.
- Stale worktree metadata is safe to prune only after the live worktree list and filesystem state are checked.

When cleaning temporary execution branches, prefer patterns such as:

- `feat/issue-*`
- short-lived task or story branches created for worktrees
- explicitly named temporary cleanup branches already merged into the target branch

### 3. Remove worktrees first when they still exist

For each in-scope clean worktree:

```powershell
git -C <repo> worktree remove <worktree-path>
```

Then verify the worktree is gone from:

- `git worktree list`
- the expected filesystem path

### 4. Delete merged local branches

Skip this step in `worktree-only` mode. Delete only authorized branches proven merged:

```powershell
git branch -d <branch-name>
```

For bulk cleanup, delete in small batches and keep command output visible. Prefer grouped explicit commands over generated one-liners so failures are easy to inspect.

### 5. Prune stale worktree metadata

Skip this step unless metadata cleanup is authorized. Run it only when the dry run lists no candidates outside the authorized scope:

```powershell
git worktree prune --verbose
```

This step is for invalid references only. It does not replace explicit verification.

### 6. Verify end state

Always finish with:

```powershell
git status --short --branch
git branch --list 'feat/issue-*'
git worktree list --porcelain
```

## Output Contract

Summarize cleanup with four parts:

1. What was deleted
2. What was intentionally left alone
3. Verification evidence
4. Remaining risks or follow-up options

If nothing is safe to delete, say so explicitly and report the blocking evidence instead of forcing cleanup.

## Common Cases

### Clean only merged `feat/issue-*` branches

Use:

```powershell
git branch --merged <target-branch> --list 'feat/issue-*'
git branch --no-merged <target-branch> --list 'feat/issue-*'
```

Delete only the branches from the first command.

### Clean only stale worktree references

Use:

```powershell
git worktree list --porcelain
git worktree prune --dry-run --verbose
git worktree prune --verbose
```

Do not claim success until both commands show only valid remaining entries.

### Clean merged branch plus matching runtime worktree

Use this order:

1. Verify main repo is clean.
2. Verify the specific worktree is clean.
3. Remove the worktree.
4. Delete the merged local branch.
5. Prune stale metadata only when authorized and after a dry run.
6. Re-check status, branches, and worktree list.

## Refusal Conditions

Refuse cleanup while a host agent still uses the worktree.

Refuse or pause cleanup when:

- the target worktree has uncommitted changes
- the branch is not merged into the requested base branch
- the repository has unexpected dirty changes and the cleanup target is unclear
- the user implicitly expects remote branch deletion without stating it
- a branch naming pattern matches both temporary and potentially long-lived branches
