---
name: business-flow-test
description: Verify an existing business flow through API or browser paths, diagnose failures, and produce scoped evidence before acceptance. Use for standalone business verification or Develop-stage business testing; ordinary unit/component regression stays with native test commands.
---

# Business Flow Test

## Responsibility and inputs

Own scoped business verification and diagnostic evidence. Normal RD order is
Develop (implementation → relevant regression → selected business verification)
→ Acceptance → authorized Release. Direct testing can enter here
without an Initiative or a development delivery chain. Keep the caller's mode,
execution owner, authorization, original assertions and result destination.

Read [Testing Standards](../../../../docs2/handbook/standards/testing-standards.md)
for selection, side effects, credentials, Browser/E2E and stage-required checks.
STANDARD also consumes the caller's approved
[Test Governance](../references/test-governance.md) and refs;
LIGHT uses its [bounded change record](../references/light-change.md).
Direct work uses the original Issue/Feature Card and accepted rule/reproduction;
apply Issue-first before repository artifacts. Do not manufacture AIDLC objects
for direct verification or LIGHT.

Resolve these facts from existing records before dependent operations:

| Input | Required meaning |
| --- | --- |
| Basis and scenario | Original AC/Rule/Test Intent, expected outcome and branch/negative cases |
| Candidate | Repository/worktree, tested revision and relevant dirty changes |
| Selection | Existing coverage, independent failure signal, necessary layer/surface, selected/unrun checks |
| Authority and dependencies | Authorized environment, side effects, identity/data, executor and scenario prerequisites |
| Handoff | Original result/card/Issue, current owner, evidence destination and stop/recovery conditions |

Missing behavior or scope returns `NEEDS_CONTEXT`; use local evidence first and
ask only for unresolved facts that change the action. A missing technical
precondition is `BLOCKED` for its dependent path. Scenario authorization does
not grant product edits, shared-data destruction, publication or extra trades.

## Select, prepare, execute

1. Read the original intent and current failure/checkpoint before retrying.
   Reuse existing tests and still-valid evidence for the same candidate, inputs
   and assertion. Select the lowest effective layer under Testing Standards;
   retain independent negative signals and approved Test Change Set constraints.
   Native unit/component checks stay with their existing commands. Add/change
   tests only under the caller's authorized asset action and allowed paths.
2. Map selected flow steps/branches to phases in the existing plan/card. Each
   phase states prerequisites, executor/verified command, observable assertion,
   evidence location, completion condition and recovery owner. Combine phases
   to match actual risk; introduce no stage enum, registry or new result schema.
3. If the actual executor needs runtime/identity/data, consume
   [66Cafe Test Context Prepare](../../66cafe/66cafe-test-context-prepare/SKILL.md)
   and its handoff fields. Verify reusable context against current candidate,
   environment, identity and capability facts. Use `verificationSurface=api`
   only for API-capable execution; browser-dependent execution keeps Browser
   prerequisites. Preserve the prepare Skill's app/dependency contract and
   `dataMode=verify` default; ensure/reset uses the original write authorization.
4. Execute the registered scenario or explicit manual actions through existing
   supported executors. Read parser/help before emitting an uncertain command;
   mark a manual path as manual rather than inventing a CLI/spec. Preserve
   current role, tenant, original business IDs and attempt limits. Query an
   Unknown order/claim/attempt before any repeat write; absence alone does not
   establish pending, and remote success does not prove unique local settlement.
5. For selected Browser paths, consume the canonical Browser Acceptance and
   applicable QA/visual protocol. Start same-tab health capture before observed
   actions, drain during execution, and verify completeness at finish. Required
   missing/truncated channels block that evidence scope. Password entry follows
   the safe input/capture boundary. If a separate Desktop surface must produce
   evidence, read [Desktop verification](references/desktop-verification.md).
6. Run the assigned checks; the caller assembles any other stage-required
   checks through existing entries before delivery. Business
   diagnosis can proceed while an unrelated gate fails only with established
   prerequisite/dependency evidence. Preserve the required Delivery blocker;
   diagnostic PASS never substitutes for FULL or Human acceptance. Source-only
   work needs only its selected controlled dependencies. E2E remains subject to
   explicit task authorization, credential preflight and existing entry limits.

For explicitly selected Playwright CLI → Jev/Harness, consume the prepared
same-run session from [src/testing](../../../../src/testing/README.md#same-run-browser-session).
Borrow its exact Chrome target and invoke the explicitly selected business flow
from that package. Jev chooses menu/business controls; CLI handles login and expiry.
Select `python -m runner run --scenario <catalog-id> --actor <profile>` with the documented environment.
Follow [Testing policy](../../../../docs2/testing/Agents.md): no executor unit/self-test chain.
Record the actual business flow and leave acceptance to the human reviewer. For AC-16,
retain fresh-response/querySnapshot/UI observations with the recording.
Keep exact readonly POST semantics and the mapped tenant/user permission preflight. Keep source capture
active through handoff and finish; preserve failed attempts. Use the session
owner for lifecycle recovery and detach borrowers without closing Chrome.

## Evidence and feedback

After a phase, blocker or repair/retest, persist evidence and attempt history,
then append selected/run/unrun, results and `selectionDelta` to the existing
Test Selection Result or direct task record. Preserve earlier results and the
Develop snapshot. Record preparation, build, execution and waiting separately
when measured; do not extrapolate a helper saving to total runtime.

Write back and read back the original plan/card progress: tested binding,
current phase, completed/remaining assertions, blocker owner, recovery condition
and one next action. A feedback write/readback failure stays pending. Never
rewrite protected planning inputs or accepted expectations to fit results.

STANDARD updates its existing Stage Result: delivery states, applicable Main
Flow progress diagram/legend, tested/remaining matrix, current versus historical
evidence, then blockers and next action. Keep local, live runtime and Browser
results separate. LIGHT/direct tasks use their concise original record. Raw
reports remain evidence rather than a second test plan.

## Result and recovery

Return existing evidence statuses (`PASSED`, `FAILED`, `BLOCKED`, `NOT_RUN`,
`NOT_APPLICABLE`, `NOT_AUTHORIZED`) per assertion, with candidate, context/run,
business IDs, actual commands/actions, artifacts and missing coverage. Required
missing proof cannot become PASS. Keep source, runtime, Browser/QA, business
acceptance and release dimensions distinct; produce no Human decision here.

| Observed result | Owner and continuation |
| --- | --- |
| Selected scope passed | Return evidence; Develop assembles the verification package for Acceptance (independent review when triggered), or direct task hands off scoped results |
| Product/test defect | Return original failure to the continuous Develop owner; use existing repair authority and retest the affected original path |
| Missing runtime/identity/data or executor | Preparation/capability owner restores that precondition; unrelated authorized paths may continue |
| Changed intent/Contract/allowed scope | Return to the original decision owner and Plan/Review under existing authorization rules |
| Unknown cause or transaction outcome | Preserve uncertainty, query original facts and identify recovery owner; no blind whole-scenario repeat |

Reuse valid evidence; changed source, configuration, identity, data or executor
invalidates only affected assertions. Retrying needs a changed precondition or
evidence-backed recovery, original limits and preserved failure history. Keep
one owner for shared runtime/data. A failed required delivery check keeps
Delivery blocked even when the selected business diagnosis passed.

Before the normal Acceptance handoff, the caller must have current evidence for
its required scope and explicit unrun reasons. A deferred E2E keeps its original
state; required live/business proof stays pending. Acceptance may review
partial work (independent review when triggered), but its completion waits for required proof. Additional
evidence requested by Acceptance returns here through the original test owner;
product fixes stay with Develop. Publication and release use their own authority.
