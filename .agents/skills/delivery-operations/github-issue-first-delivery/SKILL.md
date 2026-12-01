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

## Separate management-repository route

Use the remaining sections only when the target project's instructions
require a separate management-repository workflow.

Use the management Issue as the durable contract that lets a later Agent or
Human recover the work without reconstructing it from a worktree. Keep product
code, detailed plans, tests, commits, runtime evidence, and MR evidence in the
current product repository.

## Scope and sources

This Skill applies to the current product repository, every branch, and every
worktree. Resolve the management repository, Project, target remote, base
branch, snapshot, and worktree state from the active Issue and current Git
state. Never hard-code a worktree name as a workflow rule.

Read before acting:

1. Root and nearest `AGENTS.md` files.
2. [Workloom Issue 驱动开发](../../../../docs/handbook/workflows/issue-driven-development.md).
3. The management repository's `docs/workflows/issue-metadata.md` and the
   matching Issue template.
4. The full current Issue body, relevant comments, native relationships, and
   Project status when an Issue already exists.

During intake, use the product guide's “适用决定恢复” section to resolve applicable
decisions and later amendments. Update the owning record only when the change affects a decision or its rationale;
keep ordinary fixes in the existing task record and missing approvals as UNKNOWN.

Use `gh` with an explicit `--repo OWNER/REPO` when the current repository is
not the GitHub management repository.

## When an Issue is required

Read-only explanation, translation, and bounded discovery may proceed without
creating an Issue. Establish or recover an Issue before any of these actions:

- Creating or editing code, configuration, documentation, tests, design assets,
  scripts, or a repository-local Skill.
- Creating a branch or worktree for delivery.
- Delegating implementation or design work to an external Agent.
- Committing, pushing, opening a PR/MR, changing runtime data, or publishing.

If an Issue contract is incomplete, keep investigation read-only and return the
missing contract fields with the next action. Do not create duplicate Issues to
work around an incomplete existing contract.

## 1. Find the work item

Start with a precise, read-only duplicate search. Search title and key business
terms across open Issues, then inspect plausible matches rather than relying on
title similarity alone.

```bash
gh search issues repo:OWNER/REPO is:open "key business terms" --limit 20 \
  --json number,title,state,url
```

For each candidate, read the body, comments, `issueType`, `parent`,
`subIssues`, `blockedBy`, `blocking`, and `projectItems`.

Choose exactly one result:

- `REUSE`: the current contract already owns the requested outcome.
- `UPDATE`: the current contract owns the outcome and needs a bounded contract
  correction before work continues.
- `CREATE`: no open Issue owns the requested outcome.
- `NEEDS_DECISION`: candidates overlap in scope and a Human decision is needed.

Report the selected Issue URL, its state, and the reason. A closed Issue is
historical evidence; create a follow-up Issue when new work remains.

## 2. Select type and relationships

Use the management repository's native types:

| Type | Use when |
| --- | --- |
| `Feature` | A user or business capability can be independently delivered and verified. |
| `Bug` | Expected and actual behavior differ with reproducible evidence or a clear regression signal. |
| `Task` | An independently completable engineering, governance, documentation, test, or design-asset result. |
| `Epic` | A large outcome contains several Features. |
| `Decision` | A Human or team decision governs later work. |

Create a sub-issue only when it has its own owner, acceptance criteria,
verification evidence, or lifecycle. Use the native Parent relationship for
scope ownership. Use `blockedBy` and `blocking` only for genuine execution
dependencies. Link governing Decisions and related work in the body when they
do not express ownership or an execution dependency.

The normal hierarchy is:

```text
Epic → Feature → Task or Bug
```

A Decision may parent its dedicated execution Task. A Task may parent a
separately verifiable subtask. Keep the hierarchy shallow and keep each child
scope within its parent scope.

## 3. Create or repair the contract

Use the matching management template. The body owns Goal, Scope, Acceptance
Criteria, repository coordinates, Current State, Plan Version, and Next Action.
Native GitHub metadata owns Type, Parent, relationships, assignee, and Project
status. Keep one source for each fact so state can be recovered reliably.

For a new Issue, set Type and Project membership at creation, then set Parent
and dependencies when applicable:

```bash
gh issue create -R OWNER/REPO --type Task --project "Project Name" \
  --title "[Task][Area] concise outcome" --body-file <body-file>

gh issue edit ISSUE_NUMBER -R OWNER/REPO --parent PARENT_NUMBER \
  --add-blocked-by DEPENDENCY_NUMBER
```

Set the Project status to the Issue's actual stage. Use these mappings:

| Issue current state | Project status |
| --- | --- |
| New or unclassified | Inbox |
| Discovery | Discovery |
| Technical review, decision, or design | Design |
| Ready for implementation | Ready |
| Implementation | In Progress |
| Verification or merge review | Review |
| Done or accepted | Done |

Organization-level Issue fields that the available CLI cannot set must be
reported as `NEEDS_FIELD_OWNER`; never copy their values into the body as a
substitute. Apply the organization's required-fields policy before authorizing
repository writes.

## 4. Read back before execution

After every create or update, read back the canonical fields:

```bash
gh issue view ISSUE_NUMBER -R OWNER/REPO \
  --json number,title,state,issueType,parent,subIssues,subIssuesSummary,blockedBy,blocking,assignees,projectItems,url
```

Confirm that:

1. Type matches the work.
2. Parent and dependency relationships express the intended ownership and
   order.
3. Project status matches the current body state.
4. Target repository, base branch, snapshot, worktree state, scope, acceptance
   criteria, and authorization are sufficient for the next action.

When a create command returns an uncertain result, search by title and time,
then read candidate Issues before retrying. This prevents duplicate contracts.

## 5. Execute and communicate

Use the Issue's current body as the active contract. Record meaningful stage
changes in comments: repository and snapshot, changed paths, verification
commands and evidence, blockers, review outcome, and one next action.

Keep these responsibilities distinct:

- Issue body: current task contract.
- Issue comments: review, decision, handoff, and audit trail.
- Product repository: detailed technical artifacts and implementation.
- PR/MR: changed files and verification evidence.

When a PR/MR is opened, link it in the Issue and move the Project item to
`Review`. Keep the Issue open through merge, acceptance, and any required Human
gate.

## Conditional CLI → Desktop → CLI Verification Handoff

Use this handoff when the active Test Intent and Test Selection Result, using
the canonical Testing Standards, select a Browser or Visual evidence boundary
that the current CLI execution surface cannot produce. The trigger is the
`Lowest Effective Boundary` and its existing `testIntentRef` / selection
record. File type, page existence, or runtime availability alone does not
trigger a handoff. The handoff records references and evidence; it does not
select another test layer or duplicate Test Governance.

### Verification Issue contract

Create one existing management-repository `Task` Issue with an explicit
`--repo` and set its native Parent relationship when supported. Keep the
human-readable `## Parent` link in the body. A dedicated Issue template,
schema, registry, scheduler, queue, or Desktop automation is not required. The
Issue body must contain:

```markdown
## Parent
#<parent>

## Target Revision
<target-repository> <branch>@<commit>

## Runtime
URL: <actual endpoint>
runId: <runtime run id>
health: <readiness evidence ref>

## Test Intent
intentRef: <existing Test Intent>
lowestEffectiveBoundary: <existing selection / boundary ref>
expectedOutcome: <user-visible or business result>

## Acceptance Criteria
- AC1: ...

## Evidence Required
Browser / Console / Network / Runtime / Visual / Business Readback: <applicable items>

## Preconditions
- implementation checks: <recorded result>
- runtime: READY | BLOCKED
- account/data: READY | BLOCKED

## Boundaries
Verifier only. Do not modify product code, Runtime configuration, database or
business data without separate authorization. Do not commit, push, merge or
release.

## Verification Run
verificationRunId: <single run identity>

## Current State
READY

## Next Action
DESKTOP_VERIFY
```

Invariant: `one verification issue = one target revision + one verification run`.
A Verification Issue binds exactly one target revision and one
`verificationRunId`. The target revision and run identity remain fixed. A
revision change, a retry after a result, or a precondition recovery that needs
another run creates a new Verification Issue; prior Result comments remain
immutable audit evidence.

### Verification Result contract

The Desktop verifier appends exactly one comment to the Verification Issue:

```markdown
[VERIFICATION]

Target: <same branch>@<same commit>
Verification-Run: <same verificationRunId>
Verdict: PASS | FAIL | BLOCKED

## Acceptance Criteria
- AC1: PASS | FAIL | BLOCKED — <evidence-backed note>

## Evidence
- Browser: <driver, tab/session, route and result>
- Console: <same-tab health result>
- Network: <same-tab health result>
- Runtime: <runId, endpoint and health result>
- Visual / Readback: <applicable result>

## Findings / Blockers
<finding or blocker, with recovery owner when applicable>

## Not Run
<items and reasons>

## Next Action
CLI_CONTINUE | CLI_FIX | PRECONDITION_REQUIRED
```

The action mapping is fixed: `PASS → CLI_CONTINUE`, `FAIL → CLI_FIX`, and
`BLOCKED → PRECONDITION_REQUIRED`. The verifier observes the target revision
and writes the Result comment. It does not edit code, Runtime configuration,
or unauthorized data, and it does not commit, push, merge or release.

### Parent recovery semantics

The Parent keeps stable task context in its body. Each handoff transition adds
one `[VERIFICATION_HANDOFF]` comment with the latest values below; the latest
tagged comment is the recovery pointer and must be read before resuming CLI:

```text
verificationRef = #<verification-issue>
currentState = WAITING_FOR_VERIFICATION | REVIEW_READY | FIX_REQUIRED
nextAction = DESKTOP_VERIFY | CLI_CONTINUE | CLI_FIX
```

The initial CLI handoff uses `WAITING_FOR_VERIFICATION / DESKTOP_VERIFY`.
`PASS` updates the Parent to `REVIEW_READY / CLI_CONTINUE`. `FAIL` updates it
to `FIX_REQUIRED / CLI_FIX`. `BLOCKED` keeps `WAITING_FOR_VERIFICATION /
DESKTOP_VERIFY` when Desktop or Human owns the precondition; it uses
`FIX_REQUIRED / CLI_FIX` when CLI owns the recovery. The Result still carries
`PRECONDITION_REQUIRED`, the blocker owner, and the recovery condition.

After reading back a Result, append the corresponding updated
`[VERIFICATION_HANDOFF]` comment to the Parent before routing the next CLI
action. Keep the Verification Issue and its Result comment as the immutable
record for that run.

Before resuming, CLI reads the Parent, the referenced Verification Issue, and
the `[VERIFICATION]` Result, then verifies that revision and run identity
match. `CLI_CONTINUE` resumes the pending acceptance path, `CLI_FIX` routes to
the authorized fix path, and `DESKTOP_VERIFY` waits for a new handoff after
the recorded precondition is satisfied.

## 6. Close out

Close a child when its acceptance criteria and required evidence are complete.
Close a parent only after its required children, blocking dependencies, parent
acceptance criteria, merge state, and applicable Human gates are complete.

Before closure, read the Issue again and report:

```text
Issue: URL and Type
Parent and required children: completed or remaining
Dependencies: resolved or remaining
PR/MR and commit: references
Verification: commands and evidence
Project status: Done
Closure verdict: READY_TO_CLOSE or REMAIN_OPEN
```

## Required response format

Return a concise issue-first brief before repository writes:

```text
Issue decision: REUSE | UPDATE | CREATE | NEEDS_DECISION
Issue: URL or proposed title
Type: Feature | Bug | Task | Epic | Decision
Relationships: parent, children, blockedBy, blocking
Project state: current or proposed
Repository: remote, branch, snapshot, worktree state
Authorization: read-only | design | implementation | verification | release
Next action: one concrete action
```

After delivery, return the closeout format from section 6.
