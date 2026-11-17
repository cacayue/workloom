---
name: review-goal-progress
description: 审查目标进度与真实实现差距的方法论。Use when the user asks to audit whether an epic, story, plan, OpenSpec change, blueprint goal, or implementation is actually complete from fresh evidence. Always use for questions like 当前进度, 是否达到蓝图, 距离目标还有多少, 剩余开发, 是否可人工测试, 治理状态回填, D9/EPIC closure, or avoiding report-driven conclusions.
---

# Review Goal Progress

## Purpose

Use this skill to convert a stated goal into an evidence-backed progress verdict. The output should tell the user what the target requires, what the repo currently proves, what remains to build or verify, and which claims are supported by fresh evidence.

## Core Standard

Follow four rules:

1. Establish the requirement before judging progress.
2. Treat reports, summaries, and previous conclusions as pointers.
3. Treat source documents, code, git history, tests, runtime artifacts, and run-scoped evidence as proof.
4. Mark completion only when an acceptance item has direct implementation evidence and verification evidence.

Use this evidence pyramid:

```text
                     verdict
                        |
              requirement coverage
                        |
        code + config + migrations + UI
                        |
        tests + runtime artifacts + git diff/log
                        |
 source docs: constitution, blueprint, OpenSpec, story, plan
                        |
 reports / chat notes / generated summaries as pointers
```

Use this workflow:

```text
Goal
  |
  v
Authority map
  |
  v
MECE requirement matrix
  |
  v
Fresh evidence collection
  |
  v
Progress classification
  |
  v
Gap-backed next work
```

## Step 1: Set The Audit Question

State the audit target in one sentence:

```text
I am checking whether [goal] has reached [readiness bar] using fresh repo evidence.
```

Define the scope:

- `unit`: epic, story, OpenSpec change, runtime chain, manual-test readiness, or governance closure.
- `target`: exact path, ID, branch, change ID, task card, or runtime chain.
- `readiness bar`: design-aligned, implementation-complete, test-complete, manual-test-ready, merge-ready, or closure-ready.
- `freshness`: current working tree, current git HEAD, current runtime artifacts, and current tests in this turn.

## Step 2: Build The Authority Map

Read governing sources in order of authority. Prefer exact paths and line references.

```text
CONSTITUTION / AGENTS
  -> doc-map source_of_truth entries
  -> blueprints / freeze / decisions
  -> active AIDLC refs; historical specifications under their original scope
  -> story docs, AC, task cards
  -> code, config, migrations, frontend routes
  -> tests, run artifacts, git history
  -> reports and prior summaries
```

For this repo, start with these locations when relevant:

- `docs2/doc-map.yml`
- `docs2/corpus/`
- `docs2/references/specifications/`
- `docs2/references/openspec-history.md`
- `docs2/plans/2026-11-07-directory-retirement/` (old-path lookup)
- `.gos/rd/aidlc-docs/manifest.json` (active and archived AIDLC refs)
- `docs2/testing/cards/`
- `PROGRESS.md`
- `.gos/` and run-scoped evidence under `.gos/runs/`
- `src/backend/`, `src/web/`, and test projects touched by the target

Use commands that produce reproducible evidence:

```powershell
git status --short
git log --oneline --decorate -n 30
git diff --stat
rg "<goal|story|change|domain keyword>" docs2 src .gos PROGRESS.md
```

When the task involves code edits later, run the repo-required impact and validation tools for that edit phase. For review-only work, record the symbols and paths inspected.

## Step 3: Extract Requirements MECE

Convert source requirements into atomic acceptance items. Use a MECE matrix so each item belongs to one primary dimension.

Recommended dimensions:

| Dimension | What to extract |
| --- | --- |
| Goal outcome | Business or journey outcome the blueprint promises |
| Runtime chain | End-to-end path, state transitions, commands, background jobs |
| Data contract | IDs, payloads, recipe/profile/settings, schema, DTO, migrations |
| Tenancy and security | host/tenant ownership, permissions, isolation, auth |
| Operations UI | search pages, menus, detail pages, operator recovery paths |
| Observability | events, logs, observations, fault facts, traceability |
| Failure handling | timeout, retry, ineligible states, fail-closed behavior |
| Verification | unit, integration, E2E, manual test, task card, run artifact |
| Governance | story status, OpenSpec status, PROGRESS, doc-map, closure story |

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
- `governance`: story front matter, index, task card, OpenSpec archive, progress doc.

Mark each evidence item with:

```text
fresh: yes/no
command_or_path:
observed:
limits:
```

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
Read `references/d9-device-fulfillment.md` only for D9, device fulfillment, recipe dispatch, device observation, or manual-test readiness for the device chain.

## Anti-Contamination Checks

Before finalizing, run this self-check:

- Every `DONE` row has both implementation proof and verification proof.
- Every readiness claim points to a source path, code path, command, artifact, or git ref.
- Every report-derived claim has been traced to underlying evidence.
- Every stale artifact is labelled with its date or run ID.
- Every gap is mapped to a concrete story, task card, code path, or verification command.
- The final verdict follows the strictest critical unresolved item.

Use this wording for uncertain areas:

```text
Current evidence supports [claim]. The missing proof is [artifact/command/path]. Until that proof exists, classify this item as [PARTIAL/BLOCKED/UNKNOWN].
```
