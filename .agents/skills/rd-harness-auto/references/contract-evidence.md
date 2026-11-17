# Contract Evidence by Stage

## CURRENT and TARGET

Classify each applicable producer, consumer, persistence/readback, migration, generated client and observing test path as `CURRENT` or `TARGET`.

- `CURRENT`: cite readable repository files, concrete symbols, configuration and existing test/fixture paths. Verify reuse claims, framework versions and the actual scope of the evidence. A fixture with transactions disabled or a substituted lock establishes only its observed boundary.
- `TARGET`: define the owning Module and implementation responsibility; the input/output or event schema; tenant/permission boundaries; state, error, idempotency and concurrency semantics; persistence and result/query readback; and the Test Intent, expected observation and proposed implementation/test paths. Bind immutable configuration/version identities and recovery when applicable. Cite the current reuse foundation and identify the smallest planned change.
- Proposed files and symbols are design targets. Mark them `TARGET_NOT_IMPLEMENTED`; mark execution `NOT_RUN`. A target test path names where the observing test will be delivered, without claiming the test exists or passed. Inapplicable concerns use a grounded `NOT_APPLICABLE` reason.


## Before development

Contract accepts a complete, reviewable target chain that front/backend can independently implement and test. New implementation, migration, generated-client and test files may be planned outputs. Their present absence alone does not block Contract acceptance, PM materialize, Main Flow, Plan or planning Review.

An unresolved business or architecture decision, missing CURRENT evidence for a reuse claim, or incomplete TARGET ownership/schema/state/readback/Test Intent remains `NEEDS_CONTEXT` or `BLOCKED` under the owning stage. Human Contract acceptance remains explicit; stage launch and static checks do not approve it.

Main Flow carries the classified chain and correlation identities. Plan binds TARGET outputs to Units, dependencies, completion criteria and Test Change Set. Review validates the current foundations and the target design, scope, test observations and dependency ordering before requesting exact development authorization.

Existing Host, project, DbContext, fixture and generation entry points used as foundations must remain locatable. New counterparts need an explicit scoped delivery task and dependency rather than an invented CURRENT reference. A task that consumes a generated artifact during execution requires its authorized producer first.


## Develop and Acceptance

Develop delivers the authorized TARGET source, migration/client artifacts and observing tests, records the actual paths/symbols and applies the repository test-selection rules. Execution-time references and dependencies must resolve before their consuming command; missing prerequisites remain blocked. Zero matching tests, fixture substitutions and unrun commands retain their actual evidence status.

Acceptance verifies the implemented producer → consumer → persisted/query result → observing test chain against the accepted Contract, with real execution evidence at the selected boundary. Static design completeness and schema validation establish planning readiness; runtime, business verification and Human acceptance retain their separate gates.

This distinction preserves architecture STOP decisions, exact Unit/plan/hash bindings, protected historical approvals and migration/runtime/E2E/commit/push/merge permissions. It grants no implementation or execution authorization.
