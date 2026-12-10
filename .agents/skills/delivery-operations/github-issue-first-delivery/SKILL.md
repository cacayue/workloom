---
name: github-issue-first-delivery
description: >-
  Use for authorized GitHub Issue operations and for binding repository changes
  or delegated implementation to an existing task. Route discussion and proposed
  task splits to chat. Route requests to run existing builds or tests to the
  corresponding verification workflow.
---

# GitHub Issue-first Delivery

## Workloom route

For Workloom, read the root and applicable `AGENTS.md` files. Follow the
[Workloom Issue-driven development guide](../../../../docs/handbook/workflows/issue-driven-development.md)
for intake, worktree selection, commit and handoff.

Apply the guide’s [intake rules](../../../../docs/handbook/workflows/issue-driven-development.md#接入任务) to the requested outcome. When `pnpm flow` reports `DIRECT_FIX`, proceed within authorization without opening an Issue. Otherwise start from the local work item that covers the change. For a new slice, use [workloom-pm](../../workloom/workloom-pm/SKILL.md) to agree on acceptance, create the local file and, when authorized, sync it to GitHub. Import a web-created Issue once instead of creating a second one.

Read the bound Issue and relevant comments before starting delivery. Keep scope, evidence and status in the local work item. Use comments for a PR handoff, a blocker or an accepted closure. Return the local path and, when requested, the bound Issue link. An Issue-only request ends there.

For projects that explicitly require a separate management repository, use the
[external repository contract](references/external-repo-contract.md) instead.
