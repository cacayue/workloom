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

Apply the guide’s [intake rules](../../../../docs/handbook/workflows/issue-driven-development.md#接入任务) to the requested outcome. When `pnpm flow` reports `DIRECT_FIX`, proceed within authorization without opening an Issue. Otherwise reuse an open Issue that covers the work. If none covers it, obtain authorization to create one. For an Issue-only request, return the Issue link reported by the API or CLI to complete the task.

Use the Workloom repository as the Issue repository. Search open Issues
before creating one. Read the selected Issue body and relevant comments before
starting delivery. Record the goal, scope, non-goals, acceptance criteria,
current state and next action. Use native relationships and Project fields
only when applicable. Do not require a separate management repository, a
Project, or the Workloom verification handoff. Comment only at PR handoff, a blocking handoff, or accepted closure. For Issue creation, comments, label changes and closure, accept a successful API or CLI response without a second read. Read back only when an error or timeout leaves the outcome uncertain.

For projects that explicitly require a separate management repository, use the
[external repository contract](references/external-repo-contract.md) instead.
