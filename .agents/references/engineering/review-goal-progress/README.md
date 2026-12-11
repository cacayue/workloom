---
name: review-goal-progress
description: 按 Issue 或计划的验收条件审查目标进度，逐项区分已实现、已验证和仍缺少的证据，判断是否达到指定验收阶段。
---

# Review Goal Progress

## Step 1: Set The Audit Question

State the audit target in one sentence:

```text
I am checking whether [goal] has reached [readiness bar] using fresh repo evidence.
```

Define the scope:

- `unit`: Issue, plan, runtime chain, manual-test readiness, or governance closure.
- `target`: exact path, ID, branch, change ID, task card, or runtime chain.
- `readiness bar`: design-aligned, implementation-complete, test-complete, manual-test-ready, merge-ready, or closure-ready.
- `freshness`: current working tree, current git HEAD, current runtime artifacts, and current tests in this turn.

## Step 2: Build The Authority Map

For Workloom, start from the active Issue and its acceptance criteria. Then follow the
[repository layout](../../../../docs/handbook/repository-layout.md) to the governing
product or architecture document, the applicable decision, the task materials,
and the actual implementation and evidence. Historical specifications stay in their
source scope. When an implementation or a check does not exist, record that gap.

Use `git status --short`, `git log` and `git diff` to pin the candidate. Inspect
only the paths and checks that can answer the acceptance question.

When the task involves code edits later, run the repo-required impact and validation tools for that edit phase. For review-only work, record the symbols and paths inspected.

## Step 3: Extract Requirements MECE

Convert source requirements into atomic acceptance items. Use a MECE matrix so each item belongs to one primary dimension.

Recommended dimensions:

| Dimension | What to extract |
| --- | --- |
| Goal outcome | Business or journey outcome the plan promises |
| Runtime chain | End-to-end path, state transitions, commands, background jobs |
| Data contract | IDs, payloads, recipe/profile/settings, schema, DTO, migrations |
| Tenancy and security | host/tenant ownership, permissions, isolation, auth |
| Operations UI | search pages, menus, detail pages, operator recovery paths |
| Observability | events, logs, observations, fault facts, traceability |
| Failure handling | timeout, retry, ineligible states, fail-closed behavior |
| Verification | unit, integration, E2E, manual test, task card, run artifact |
| Governance | Issue status and acceptance record |

Each requirement item should include:

```text
REQ-ID:
Source:
Requirement:
Expected proof:
Dimension:
```

## Step 4: Collect Fresh Evidence

Gather evidence by walking from requirement to implementation. Use current files and current commands.

Evidence classes:

- `source`: exact source requirement path and line.
- `implementation`: code path, class, route, migration, config, DSL, or UI menu.
- `integration`: caller/callee chain, API contract, event path, queue, or runtime route.
- `verification`: passing command, artifact path, screenshot, run JSON, or test report.
- `governance`: Issue status, plan, and acceptance record.

Mark each evidence item with:

```text
fresh: yes/no
command_or_path:
observed:
limits:
```

Grade each claim as directly run (直接运行), static evidence only (间接静态), or unverified (未验证). Do not mark a claim complete if the evidence covers only part of it. Summarize long logs with the command, result and source location; reopen the relevant raw excerpt when needed. See the [engineering standard](../../../../docs/handbook/standards/engineering-and-writing.md#工程变更).

Use reports as navigation aids. Promote a report claim to evidence only after finding the underlying source, code, git commit, test, or artifact.

## Step 5: Judge Progress

Use these statuses consistently:

| Status | Meaning |
| --- | --- |
| `DONE` | Requirement has implementation evidence and verification evidence. |
| `PARTIAL` | Some implementation exists, and one required proof class is missing. |
| `BLOCKED` | External dependency, missing credential, broken runtime, or unavailable artifact prevents verification. |
| `TODO` | Requirement has no direct implementation evidence in the current review. |
| `UNKNOWN` | Source or evidence cannot be located with current scope; include the next command to resolve it. |
| `SUPERSEDED` | Requirement is covered by a newer source of truth; cite that source. |

Classify the whole target with the strictest unresolved critical item:

```text
READY: all critical requirements DONE, remaining items are low-risk governance cleanup.
PARTIAL_DONE: core implementation exists, critical verification or observability gaps remain.
BLOCKED: current evidence collection or verification is stopped by a concrete blocker.
NOT_READY: critical requirement is TODO or UNKNOWN.
```

## Step 6: Produce The Review

Keep the verdict short and put detailed reasoning in matrices. Include these sections:

- `Verdict`
- `Scope`
- `Target Standard`
- `Actual Progress`
- `Flow`
- `Remaining Work`
- `Evidence Appendix`

Read `references/report-template.md` when drafting the final review.
Read `references/flow-patterns.md` when the target needs an ASCII flow.
For domain-specific reviews, derive the evidence chain from the current Issue and implementation. See the [device fulfillment example](references/device-fulfillment.md).
