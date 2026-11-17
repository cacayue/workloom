---
name: rd-harness-review-change
description: Review AIDLC Units, create the planning commit, and secure Unit-bound development authorization.
---

# Review Change Skill (rd-harness-review-change)

## Shared Contracts

Read [Initiative Contract](../references/initiative-contract.md), [AIDLC Stage Contract](../references/aidlc-stage-contract.md), [Capability Contract](../references/capability-contract.md), [Test Governance](../references/test-governance.md), and [跨仓研发文档同步](../references/management-documentation.md) before execution. Record outcomes with [Stage Result](../templates/stage-result.md), [Human Decision](../templates/decision.md), and [Execution Checkpoint](../templates/checkpoint.md).

## Necessary Inputs

- Initiative, `requirementsRef`, `workflowPlanRef`, `unitRefs`, `auditRef`, and `stateRef`.
- `unit-plan-review-ready` and Story/Contract -> Unit mappings.
- PM/UI/Contract refs and mappings.
- Candidate `testGovernanceId`, Test Intent -> Test Change Set mappings, and Governance Profile.
- Candidate governance revision, owner fields, and validity state.
- AIDLC artifact and Unit schema validation results, current branch, and Git diff.
- Identified architecture, testing, security, migration, and rollout risks.

## Authorization readiness evidence

Apply [Contract Evidence by Stage](../references/contract-evidence.md): validate readable `CURRENT` foundations and independently implementable `TARGET` definitions with Unit ownership and dependency ordering. New source/test existence and execution evidence are Develop/Acceptance checks; preserve `TARGET_NOT_IMPLEMENTED` and `NOT_RUN`.

Before creating the planning commit or accepting `development-authorization`,
re-read current code, Host/Module references, and framework package sources.
Record command, exit status, and artifact path for each applicable check:

- `scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py`
  and `scripts/delivery-gates/shared/scripts/lint_json_schema.py` for the
  current artifact and Unit schemas. Validate candidate Units with
  `uv run --project scripts/delivery-gates --locked python scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py --repo-root . --initiative <initiative-id>`.
  Before authorization, repeat with `--plan-ref <full-plan-commit>` to read the
  committed Units and compare source references using adapter semantics.
  Also run `uv run --project scripts/delivery-gates --locked python scripts/delivery-gates/shared/scripts/lint_json_schema.py <unit-ref> scripts/delivery-gates/shared/schemas/aidlc-execution-unit.schema.json`.

- `.agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py --plan
  --domains --require-domains` and
  `.agents/skills/rd-harness-auto/main-flow/scripts/check_domain_map.py` for
  applicable Main Flow revisions.
- CURRENT foundations or complete TARGET definitions for ProjectReferences, `[DependsOn]`/DI registrations, test Host/fixture,
  owning `DbContext` and migration, generated-client source/consumer, and each
  producer -> consumer -> persisted readback/test chain.
- The shared-file DAG: one accountable Unit per shared file, dependency edges,
  and the recorded reason for an independent task.

Separate static checks, real execution, unrun checks, and failures in the Stage
Result.

## Fail-closed Checks

For frontend Units, review the proposed handoff against [Frontend Execution](../references/frontend-execution.md): the selected executor/model respects the user's choice, API/UI dependencies are accepted, allowed paths and shared-file ownership are explicit, and verification/recovery have an owner. Record executor-readiness items for Develop to check at dispatch. A missing runtime conversation ID before dispatch is expected; keep session metadata in execution evidence and retain the existing Unit and authorization schemas.

For Backoffice modal actions, check the plan against the [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract). Return split task-wide action ownership, unspecified visibility/validation/outcomes, or missing scroll/wrap and composed-container scenarios to UI/Plan. Check that control relocation covers callers/events/locales/tests and preserves business behavior; runtime evidence is selected here and produced during Develop/testing.

- AIDLC ref or Unit schema validation fails -> BLOCKED (or return to Plan).
- Second layer test coverage lacks `independentSignal` -> BLOCKED.
- `ADD` admission fields missing -> BLOCKED.
- Journey E2E admission fields missing -> blocking finding; keep the test in `unrun`.
- Missing `basisRef/expectationDelta` for assertion changes -> BLOCKED.
- Bulk legacy-test cleanup in the Change -> blocking finding and route to the independent test-asset plan.
- A protected `planRef` reference cannot be resolved, or its applicable protected value/text comparison is semantically inconsistent -> BLOCKED; apply the shared Initiative Contract comparison, preserve the protected reference, record progress in Stage Result, and do not rewrite the old decision payload or auto-rebind.
- A planning commit, governance ref, or revision differs -> apply the shared Initiative Contract semantic comparison. Pure JSON formatting and authorized source changes may preserve authorization; semantic impact follows that contract to the corresponding planning review and user decision.
- Bare acceptance labels, prose-only evidence refs, or a plan path that cannot be parsed by the candidate path-binding check -> BLOCKED.
- Missing applicable CURRENT foundation evidence, incomplete TARGET producer/consumer/readback, ProjectReference/Host fixture, migration or generated-client definitions, or unsafe shared-file DAG -> BLOCKED; record grounded `NOT_APPLICABLE` findings for other slices.
- Current source or framework-version evidence is stale, or the Unit inventory differs from the plan -> BLOCKED.
- Compare Unit `allowedPaths`, Domain Map task `paths`, and the actual changed-file list separately. Task paths refine the Unit permission envelope; they do not replace it or authorize a path outside it.

## Planned Capability Table

| Requirement | Skill ref / command | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `gstack-plan-eng-review` | Reviewing arch, boundary, test, risk | ref & full Change artifacts readable | Review built-in checklist | 1 | `BLOCKED` |
| `required` | AIDLC artifact and Unit schema validation | Review start, after revise, before commit | Initiative refs and Units readable | Retain command/error and return Plan | 2 | `BLOCKED` |
| `conditional` | `gstack-plan-ceo-review` | Product value, scope, priority changes | ref & PM materialized readable | Return to PM `materialize` | 1 | `BLOCKED` |
| `conditional` | `gstack-plan-design-review` | UI trace or baseline changes | ref & `uiRef` readable | Return to UI | 1 | `BLOCKED` |
| `conditional` | `architecture::abp-compliance-analyzer` | Change involves ABP Module/layer | ref & target Module readable | Record ABP finding -> Plan/Contract | 1 | `BLOCKED` |
| `conditional` | `gstack-cso` | Security, permission, or abuse risks | ref & trust boundary locatable | Record security finding -> Human | 1 | `BLOCKED` |

## Imperative Steps

对客设计使用外部参考时，检查[参考对照和素材采用决定](../references/design-techniques.md#reference-overlap)；有动效的交互检查[落位、中断与减少动态效果](../references/design-techniques.md#product-motion)。

1. Lock onto the Initiative and candidate Units; read all five stable refs, current framework sources, Host/Module code, and codebase evidence.
2. Validate the AIDLC repository contract and execution-facing Unit schemas with the read-only validators, resolve all Unit refs against candidate files, then run the existing flow/domain checkers when applicable. Defer `scripts/delivery-gates/shared/scripts/governed_aidlc_preflight.py` until Develop has an approved `development-authorization`, because it compiles and writes execution packages.
3. Conduct engineering review for completeness, Module/Interface boundaries, producer -> consumer -> readback chains, task ordering, tests, migration, Host/fixture, generated client, shared-file DAG, and rollback.
4. Verify Governance Profile, business grounds, single `primaryLayer`, existing coverage, Test Asset Action, and commands. Missing secondary-layer justification, `ADD` fields, E2E fields, or assertion authority are blocking findings. Route bulk legacy-test cleanup to the independent test-asset plan.
5. Apply Product, Design, ABP, or Security review based on risk.
6. Resolve findings against current accepted decisions. Complete authorized candidate corrections; present only unresolved material choices and their concrete impact to the Human owner under Initiative Contract.
7. Update AIDLC artifacts, Test Change Set, and `approvedScope` within the same call. Re-run contract validation.
8. Ensure staging area only contains the planning artifacts and allowed docs. Create the planning commit. Before authorization, resolve every Unit ref with `git show <planRef>:<path>` and compare the committed content with the current file.
9. Form `testGovernanceRef`: `<planRef>#test-governance` for `LOCAL_LIGHT`, or a governance manifest for `GOVERNED_EXPANDED`; bind the approved revision, owner fields, and validity state.
10. Resolve the full planning commit SHA and present it with exact `unitRefs`, `testGovernanceRef`, `testChangeSetRef`, approved revision and `approvedScope` in one reviewable authorization request. Reuse an applicable Human confirmation under Initiative Contract before asking again; record `development-authorization` with the full resolved SHA and original approval source.
11. Persist capability and decision references. Check the management Issue current plan, required Comment, durable knowledge, and design references; record the sync outcome in the Stage Result before recommending `rd-harness-develop-change`.

## Test Governance Responsibility

- Bind candidate `testGovernanceId` into a definitive `testGovernanceRef`.
- Validate owner, revision, source/basis refs, and validity before authorization.
- Reject any test additions or changes lacking strict justification (e.g., E2E admission, basisRef).

## Human Checkpoints

| Decision | Criteria | Next Step |
| --- | --- | --- |
| `approved` | Planning commit, governance refs/revision, risks, & `approvedScope` clear | Record `development-authorization` for exact hash, enter Develop |
| `revise` | Findings require further modification | Stay in Review or return to Plan |
| `stop` | Current Change development halted | Record reason & recovery conditions |

## Evaluation Invariants

- Human owner authorizes based on a finalized review package.
- Planning commit is formed *before* authorization; authorization explicitly cites exact commit hash.
- Every existing authorization retains its exact `planRef` reference and protected source/value comparison; it never auto-rebinds. A progress-only revision/ref typo is repaired by restoring the protected reference and recording progress in Stage Result. A planning/ref change with semantic impact follows the Initiative Contract and requires the corresponding new authorization.
- Test Change Set must include business basis, single primary layer, ADD/E2E proofs, exact commands, and bind to `testGovernanceRef`.
- Revisions successfully pass the AIDLC artifact and Unit schema validators.
- Every authorized Unit has a resolved CURRENT project or an explicit TARGET foundation task and observable result path; applicable Host/fixture, migrations, generated clients and chains have CURRENT evidence and complete TARGET definitions under Contract Evidence by Stage.
- Each shared file has one owner and a dependency-safe path through the Unit DAG.

For settings changes, check the plan against [设置页分组与间距](../../../../docs2/handbook/standards/frontend-standards.md#设置页分组与间距) before authorization. Return unexplained always-visible multi-topic forms, ambiguous group or spacing ownership, and missing composed-page acceptance scenarios to UI/Plan.

## Main Flow continuity review

For plans adopting [Domain Delivery Map](../references/domain-delivery-map.md),
run the bound flow/Unit/domain checker with `--require-domains`. Review accepted
domain/data ownership, frontend feature boundaries, directory responsibilities,
task DAG, backend-to-frontend sequencing and final integration coverage. Compare
every `dependencyExceptionReason` with CURRENT provider readiness or TARGET producer-before-consumer delivery ordering and record
the manual dependency verdict before authorization. Compare
task paths and scaffold side effects with Unit allowedPaths and approvedScope;
verify every actual Workflow Plan Unit is represented. Check source decisions
and server-authoritative rules semantically, beyond structural validation.
Bind domain/map hashes in existing planning evidence before exact authorization.
Missing/proposed ownership or changed scope returns to Contract/Plan. Historical
authorizations retain their original binding until an applicable plan revision.

For applicable plans, consume [Main Flow Contract](../references/main-flow-contract.md), the PM-bound flow, companion Unit map and original PM/UI/Contract. Check source hashes and the actual Unit inventory, then walk result-to-entry handoffs, identity/version continuity, critical branches and recovery. The structural checker proves references/reachability, while this review judges semantics.

Before development authorization, return unresolved missing steps, unsupported extra scope, stale bindings, disconnected outcomes, absent support rationale, missing CURRENT foundations or an incomplete TARGET producer -> consumer -> readback definition to Plan/the source owner. Bind the reviewed flow/map refs and hashes in review evidence under the existing approved plan/scope. A matching AC label or green schema validator alone cannot establish a working business chain. Record NOT_APPLICABLE with grounds for bounded local work.

For technical supplements, verify source/evidence/view bindings and adopted-recommendation mappings. Check local reuse claims and version applicability; unresolved decisions affecting a Unit must be resolved before its authorization. A green business-flow checker does not validate technical research.

## Permission changes

Before authorizing development, check that the Unit covers registration and a regression test for every deciding service. A test planned only for the definition owner leaves the other consumer uncovered. See [consumer and menu checks](../../../../docs2/handbook/standards/backoffice-permission-menu-chain.md#p1-check-the-consumer-before-the-grant).
