# AIDLC Stage Contract

## Applicability

This contract applies only to the `STANDARD` route selected by `rd-harness-auto`. A `LIGHT` change uses `references/light-change.md`. AIDLC package execution follows the STANDARD route and its development authorization.

## Shared input envelope

Every stage resolves the current Initiative through
`.gos/rd/aidlc-docs/manifest.json` and consumes only refs whose owner, revision,
validity, path, and file have passed the artifact contract validator. RD state is
resolved separately from `.gos/rd/initiatives/<initiative-id>/`.

`requirementsRef` may point to a legacy Markdown requirement or a structured PM
JSON input. For structured input, the artifact validator also validates its PM
schema, resolves `viewPath` inside the same Initiative, and checks that the
generated Markdown matches a deterministic rebuild. Stages read product facts
from the validated input and use the generated view for human review.

Registration follows artifact maturity. Set `registrationStage: inception` in
`initiative.json` while PM/UI/Contract and Plan inputs are being formed. Require
real `requirementsRef`, `auditRef`, `stateRef`, the questions directory, and RD
governance records. Keep unavailable `workflowPlanRef` and `unitRefs` absent;
validate every reference that is present. Never create placeholder execution
Units to register a PM skeleton.

Plan produces its Workflow Plan and execution-facing Units. At Plan handoff to
Review, set `registrationStage: planned` and require `workflowPlanRef` plus
nonempty `unitRefs`. Existing entries without `registrationStage` retain the
strict planned contract. Registration maturity does not grant authorization.

| Consumer | Required input | Produced later |
| --- | --- | --- |
| PM skeleton | Inception registration and current product facts | PM acceptance |
| UI | Valid inception/planned registration and accepted skeleton bound to current PM input | UI baseline and acceptance |
| Contract | Accepted PM and UI baseline | Contract Batch and acceptance |
| PM materialize / Plan entry | Accepted PM/UI/Contract refs required by the stage | Materialized PM, Workflow Plan and Units |
| Review / Develop | Planned registration and complete planning refs | Review produces exact development authorization; Develop consumes it |

Use the existing validator to rebuild the manifest after writing real source
records. For UI input admission, run the stage-specific check documented in
`scripts/delivery-gates/docs/integration-with-aidlc.md`; this verifies PM input
and acceptance, while the UI Skill still owns design-system and executor checks.
Execution Unit validation and package compilation reject inception entries.
Missing or stale inputs required by the consuming stage return `BLOCKED`;
GitHub status and historical output never substitute for governance facts.

Acceptance records evidence reconciliation; independent read-only review follows the [shared trigger](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/task-coordination.md#independent-review-trigger). A `DONE` result means the agreed scope's required evidence is present and reconciled; it never substitutes for `human-acceptance` or `release-authorization`. Stage Result versions, including unknown versions and active-task adoption, follow [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md#stage-result-contract-version).

## Stage mapping

| Stage | AIDLC activity | RD Harness responsibility |
| --- | --- | --- |
| Root | Read `stateRef` and governance decisions | Route the next stage and validate canonical worktree binding |
| PM | Write intent, Requirements, Questions, Stories, and audit | Decide product outcomes, metrics, Journey, and Acceptance |
| UI | Consume `requirementsRef`; publish `uiRef` | Own visual and interaction contract |
| Contract | Consume `requirementsRef` and `uiRef`; publish Contract refs | Own Module, Interface, state, permission, error, and Test Intent |
| Plan | Produce `workflowPlanRef`, execution-facing `unitRefs`, and Test Change Set | Select Profile, scope, tests, and Review checkpoint |
| Review | Validate all refs and Units | Create planning commit, `approvedScope`, and Unit-bound development authorization |
| Develop | Consume only authorized Delivery Gates Execution Packages | Implement and verify; create bounded checkpoint commits only with `checkpointCommits: allowed`; `forbidden` prohibits checkpoint commits |
| Acceptance | Compare Requirements, Units, diff, and evidence | Reconcile evidence (independent review when triggered) and request Human acceptance |
| Release | Complete Initiative delivery refs and state | Enforce release authorization, Git handoff, canary, and closeout |

## Delivery Gates handoff

Plan writes execution-facing Unit JSON documents conforming to
`scripts/delivery-gates/shared/schemas/aidlc-execution-unit.schema.json`. Review
records a `development-authorization` conforming to
`aidlc-development-authorization.schema.json`. Develop invokes
`governed_aidlc_preflight.py` and consumes only the resulting
`.gos/work/delivery-gates/initiatives/<initiative-id>/execution-packages.json`.

Authorization binds the exact `unitRefs`, reachable Git `planRef`,
`testGovernanceRef`, `testChangeSetRef`, approved revision, and approved scope.
The exact binding is checked before execution. Semantic drift in Contract, Test
Intent, Test Change Set, commands, protected inputs, acceptance, or approved
scope returns to Review for the corresponding new authorization. Pure JSON
formatting, approved source changes inside the existing scope, and progress-only
revision/ref mistakes preserve the authorization when the protected binding and
observable behavior remain intact; a progress mistake is repaired by restoring
the protected reference and recording progress in Stage Result. The old decision
payload is not rewritten and exact refs are not auto-rebound.

Executed verify rebuilds the active development decision and checks the plan,
Unit commands, and scope against the approved Git `planRef`. Repository review
and decision records establish execution authorization. Develop executes
verification before the normal Acceptance handoff, using
the freshly compiled packages, and records command results. Acceptance reviews
the bound report and returns missing/invalid proof to Develop. Structural-only
verification records commands as `unrun` and returns `BLOCKED`.

Historical OpenSpec material remains readable through the AIDLC archive
manifest. Its archival classification does not determine AIDLC or RD governance
state.

## Derived Main Flow handoff

Applicable STANDARD workflows consume [Main Flow Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/main-flow-contract.md) at PM materialize→Plan, then Review/Develop/Acceptance. This is a versioned derived handoff under existing stage approvals, with applicability/legacy rules; no new stage enum or decision type. Structural checks and semantic continuity review are separate evidence.
