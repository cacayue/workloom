---
name: rd-harness-auto
description: Route existing business-flow verification to business-flow-test, or route a software change through LIGHT or STANDARD delivery. Use for standalone flow testing, confirmed bugs, feature planning, and recovery of an existing RD initiative.
---

# RD Harness Auto

First resolve whether the request is verification of accepted behavior or a
software change. Direct business verification uses
[business-flow-test](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/business-flow-test/SKILL.md) and the
original Issue/card; no delivery mode, Initiative or development authorization
is invented for that task. Ordinary low-level regression uses native checks.
When a discovered defect requires implementation, preserve its evidence and
select LIGHT/STANDARD using the existing repair authority and criteria below.
A verification-only request keeps its read/write and repair boundary.

For a software change, select a delivery mode and load only its rules. Keep the
current authorized stage during recovery. Direct verification is an entry
intent, not a new RD stage or Test Governance Profile.

## Canonical source and command contract

The active Issue selects the target product checkout. Product Skills, policies, indexes and cross-repository references are resolved from that checkout; a management-repository snapshot never serves as a fallback source. Persisted Main Flow and Domain Map refs follow [Portable Source Reference Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/source-reference-contract.md): repository identity, repository-relative path, commit and SHA-256; workstation absolute paths are rejected. Before loading a stage, read [跨仓研发文档同步](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/management-documentation.md) and record the management/product repository, ref, source path and readback status. Use [RD Harness Command Index](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/command-index.md) for the exact script paths, interpreter and arguments. A missing checkout or source returns `BLOCKED` / `NEEDS_CONTEXT`.

## Delivery-mode routing

| Current evidence | Mode | Next action |
| --- | --- | --- |
| Existing rule or accepted target is clear; actual behavior is evidenced; allowed paths and verification are bounded | `LIGHT` | Read [Light Change](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/light-change.md), then execute `rd-harness-develop-change` with `deliveryMode: LIGHT` |
| New or materially changed product rule, UI contract, Interface, or broad delivery outcome | `STANDARD` | Read the shared contracts and route to the appropriate stage below |
| Evidence cannot determine either mode | `NEEDS_CONTEXT` | Perform bounded investigation or request the missing business decision; do not create planning artifacts to fill the gap |

The user may request a mode, but a requested `LIGHT` route still escalates when its exclusion criteria apply. State the mode, evidence, allowed paths, verification, and one next action before writing.

## Testing before acceptance

```text
Plan → Review → Develop [implement → relevant regression → selected business testing]
             → Acceptance [scope/evidence reconciliation] → authorized Release
Direct accepted-flow verification → business-flow-test → scoped evidence handoff
```

Develop owns the verification package before the normal Acceptance handoff.
Use `business-flow-test` when selected business/API/Browser evidence is needed;
native source checks and stage-required complete gates retain their entries.
Acceptance consumes valid current-candidate evidence. Missing proof returns to
the original test owner for supplementation; defects return to the continuous
Develop Worker, changed intent/scope to Plan/Review. Required missing proof
blocks completion; independent authorized work and valid partial evidence remain.

Independent read-only review follows the trigger in [Task Coordination](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/task-coordination.md#independent-review-trigger). Existing frontend and vertical-slice QA requirements keep their own triggers.

## Technical discussion and delegation

For technical choices or delegated work, read [Task Coordination](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/task-coordination.md).
It defines fact-finding, Human decisions, role ownership and handoff. Reuse existing
approval under [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md); retain the current stage and WIP during recovery.

## Frontend execution routing

Route bounded frontend implementation to Pi with OpenAI `gpt-6.1-sol` through one continuous native Worker. Root retains scope, dependency decisions and final acceptance; an independent Reviewer checks the completed diff and evidence when the shared trigger applies. Apply [Frontend Execution](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/frontend-execution.md) to both LIGHT and STANDARD, including direct Develop calls. Keep short read-only explanations local and follow an explicit task executor/model choice when supplied.

## LIGHT

Read [Light Change](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/light-change.md). Do not rebuild Initiative decisions, require AIDLC refs, compile execution packages, or invoke an AIDLC verifier for this route. Complete repository-native checks and any selected business testing before the LIGHT acceptance branch of `rd-harness-accept-change`. Keep its concise record and original escalation rules.

## STANDARD

Read [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md) and [AIDLC Stage Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/aidlc-stage-contract.md) to recover decisions, state refs and worktree binding. Then load the selected stage. That stage owns capability, test-governance and management-sync loading at its use points; reuse material already read in this session.

| Intent or current fact | Recommended Skill |
| --- | --- |
| Establish product facts | `rd-harness-pm` |
| Establish or revise an accepted UI baseline | `rd-harness-ui` |
| Existing-page screenshot diagnosis, bounded UI repair, Pen preview, or visual comparison | `rd-harness-page-ui` |
| Define a Delivery Slice Contract Batch | `rd-harness-contract` |
| Assemble a cross-step business goal, domain/collaboration views and annotated delivery directories from PM/UI/Contract before applicable Plan handoff | `rd-harness-main-flow` |
| Produce an AIDLC Workflow Plan, Units, and Test Change Set | `rd-harness-plan-change` |
| Review Units and prepare development authorization | `rd-harness-review-change` |
| Implement authorized Execution Packages | `rd-harness-develop-change` |
| Reconcile the verification package; independently review when triggered | `rd-harness-accept-change` |
| Archive, hand off, and close canary evidence | `rd-harness-release-change` |

For STANDARD, rebuild `decisions.active.json` from `decisions.jsonl`, validate canonical worktree binding, and follow the selected stage's contract. Register PM/UI/Contract work as `inception` using real available refs; Plan publishes complete planning refs as `planned` at its handoff. Validate inputs required by the consuming stage. Missing required inputs are `BLOCKED`; future stage outputs do not block earlier stages. See the shared AIDLC Stage Contract for registration and UI admission.

When feedback arrives during an active stage, retain that stage and authorized scope. Route visual corrections to UI, changed business facts to PM, and engineering ownership/mechanisms to Contract. Use existing source decisions before asking again. A screenshot of an in-progress PM-driven design remains UI-stage evidence; use page-ui for a bounded existing-page repair. Analysis alone stays read-only. For UI feedback details, follow the UI journey/state workflow.

Before a stage writes, consume the latest accepted decisions and source facts from the current Initiative and plan refs. Summaries, comments, and prior agent output provide navigation; the referenced source artifact provides the fact. When versions or worktree state differ, report the drift, preserve valid work, and route only the affected scope for review.

## Shared status

- Skill status: `DONE`, `DONE_WITH_CONCERNS`, `BLOCKED`, `NEEDS_CONTEXT`.
- Evidence status: `PASSED`, `FAILED`, `BLOCKED`, `NOT_RUN`, `NOT_APPLICABLE`, `NOT_AUTHORIZED`.
- Human decisions use a controlled `decisionType` and `approved | revise | stop` outcome.
- `DONE` means the agreed scope's required evidence is present and reconciled for the current candidate. Human acceptance and release authorization stay separate decisions; `DONE` alone never authorizes release.
- Stage Result `resultContractVersion` semantics, including unknown values and adoption by active tasks, are defined once in [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md#stage-result-contract-version).

STANDARD stages record management-repository synchronization in their Stage Result. LIGHT records its concise change record in the owning Issue or local delivery handoff and does not claim a Commit, push, merge, or human acceptance that did not occur.
