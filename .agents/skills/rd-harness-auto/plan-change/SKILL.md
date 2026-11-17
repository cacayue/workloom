---
name: rd-harness-plan-change
description: Plan stage for producing AIDLC Workflow Plans, execution-facing Units, and Test Change Sets.
---

# Plan Change Skill (rd-harness-plan-change)

## Shared Contracts

Read [Initiative Contract](../references/initiative-contract.md), [AIDLC Stage Contract](../references/aidlc-stage-contract.md), [Capability Contract](../references/capability-contract.md), [Test Governance](../references/test-governance.md), and [跨仓研发文档同步](../references/management-documentation.md) before execution. Record outcomes with [Stage Result](../templates/stage-result.md), [Human Decision](../templates/decision.md), and [Execution Checkpoint](../templates/checkpoint.md).

## Necessary Inputs

- Accepted `pm-acceptance(mode=materialized)`, `ui-acceptance`, `contract-acceptance` and refs.
- Trace matrices for Story, design, and contract.
- Contract Batch and versioned Interface refs for each Slice.
- Test Intent IDs/refs; grounds for confirmed bugs or clear existing Test Cards.
- 修改必要性：行为差异、已有解法（复用点或不足原因）与最小改动范围，记录在现有 plan/Stage Result。
- Current code structure, AIDLC refs, Git state, and test entries.
- Delivery dependencies, rollout/rollback constraints.

## Framework and executable plan preflight

Apply [Contract Evidence by Stage](../references/contract-evidence.md) before binding Units. Classify each applicable chain as `CURRENT` or `TARGET`; bind complete TARGET outputs to their owner Unit, dependencies, completion criteria and Test Change Set. New file existence and execution evidence are Develop/Acceptance checks.

For Units with frontend implementation, use [Frontend Execution](../references/frontend-execution.md) when preparing the handoff. In the existing plan/Stage Result, identify the frontend scope, intended executor/model or explicit override, native owner responsibility, accepted API/UI dependencies, shared-file ownership and selected checks. Use source refs for the handoff and keep external session/process details in execution evidence once dispatch occurs. Plan prepares the authorized task boundary; implementation dispatch remains a Develop action after authorization.

Re-read the current source before binding Units. The checkout currently observes
ABP `10.0.2` from backend `.csproj` files and Vue `3.5.27`, Ant Design Vue
`4.2.6`, and Pinia `3.0.4` from `src/web/pnpm-workspace.yaml` and
`src/web/pnpm-lock.yaml`. Resolve these values on each revision; they guide
evidence collection and do not become a new version gate.

| Plan concern | CURRENT foundation evidence or complete TARGET delivery definition before authorization |
| --- | --- |
| Host and Module assembly | CURRENT `.csproj`/`[DependsOn]`/DI sources; TARGET project/registration edges and scoped foundation task; test Host and startup isolation definition |
| Producer -> consumer -> readback | CURRENT symbols/result/observing test sources; TARGET producer, consumer, persisted result or query, and planned observing test path with complete Interface semantics |
| Migration and persistence | Owning `DbContext`, migration source/history table, startup side effects, staged artifact/retry behavior when applicable, and test fixture |
| Generated client and frontend | OpenAPI/generated source, generation command or source ref, transport consumer, page/state owner, and affected test |
| Test Host and fixture | CURRENT test project/Host/fixture sources; TARGET counterparts and dependency registration tasks, planned provider prerequisites and exact command; execution readiness recorded at Develop |
| Shared-file DAG | One accountable Unit per shared file, explicit dependency edges, and a reason for any independent task |

Retain each row only when the slice uses that concern; otherwise record
`NOT_APPLICABLE` with the source-grounded reason. Inspect the selected ABP Host
DI chain and existing Module/setting/timezone service before planning a new one.

For runtime or staged migration work, resolve the applicable
[startup and artifact checks](../release-change/SKILL.md#runtime-and-staged-migrations)
before choosing the execution sequence. For an existing page increment, inspect
its actual route, shared component, retained fields/actions and the authorized
read API together; distinguish accepted requirements from new scope decisions.

The read-only planning consumers are
`scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py`,
`scripts/delivery-gates/shared/scripts/lint_json_schema.py`,
`.agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py`, and
`.agents/skills/rd-harness-auto/main-flow/scripts/check_domain_map.py`.
For a candidate Plan, validate each Unit and its repository-relative source
references before asking for development authorization. For the committed plan,
repeat the artifact command with `--plan-ref <full-plan-commit>`; it reads Units
from that commit and compares source references using the adapter semantics.
Run the read-only artifact and Unit validators with their actual arguments:
`uv run --project scripts/delivery-gates --locked python scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py --repo-root . --initiative <initiative-id>`
and
`uv run --project scripts/delivery-gates --locked python scripts/delivery-gates/shared/scripts/lint_json_schema.py <unit-ref> scripts/delivery-gates/shared/schemas/aidlc-execution-unit.schema.json`.
The adapter's `_assert_file_matches_plan_ref` in
`scripts/delivery-gates/shared/scripts/aidlc_delivery_adapter.py` is the
binding semantics. Run
`scripts/delivery-gates/shared/scripts/governed_aidlc_preflight.py` only in
Develop after `development-authorization`; it requires approved authorization
and writes execution packages.

## Fail-closed Checks

- Semantic drift in Test Intents relative to Contract without Contract regeneration -> BLOCKED.
- Test Intents missing from Contract or lacking business grounds -> BLOCKED.
- `ADD` action selected for test asset without admission criteria -> BLOCKED.
- Bare acceptance labels such as `AC01`, prose-only `acceptanceRefs`, or expected evidence without a parseable artifact path -> BLOCKED.
- A Unit with missing applicable CURRENT foundation evidence or incomplete TARGET ProjectReference, Host/fixture, migration, generated-client, or producer/consumer/readback delivery definitions -> BLOCKED; record `NOT_APPLICABLE` with grounds when a concern is outside the slice.
- Shared files have parallel owners without a dependency edge or explicit dependency exception -> BLOCKED.
- CURRENT framework or Host foundation evidence is stale or cannot be resolved from current source -> BLOCKED.

## Planned Capability Table

| Requirement | Skill ref | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `aidlc-codex-host-adapter` | Producing Workflow Plan and Units | stage-required inception refs and approved answers readable; Workflow Plan/Units become required at planned handoff | Preserve question/checkpoint and pause | 1 | `BLOCKED` |
| `required` | AIDLC artifact contract validator | Before publishing `unitRefs` | Initiative and governance roots readable | Retain validation error | 2 | `BLOCKED` |
| `conditional` | `architecture::arch-pr-slicing` | Candidate Change crosses Modules or hard deps | ref & Module evidence complete | Plan built-in slicing dimensions | 1 | `BLOCKED` |

## Imperative Steps

1. Investigate existing specs, code, adjacent changes, current framework sources, Host/Module assembly, and frontend package sources. Record the necessity answers before accepting a new abstraction or extension point. Select `LOCAL_LIGHT` or `GOVERNED_EXPANDED` based on architecture contracts.
2. Compare PM materialized, UI/Contract refs, and Test Intents. Return to Contract if semantics drift.
3. Plan generates `LOCAL_LIGHT` Test Intent for confirmed bugs/clear rules; otherwise consume Contract's Test Intent.
4. Produce the accepted `workflowPlanRef` and map Story/Contract/UI/Test Intent refs to cohesive AIDLC Units. Have Human confirm direction.
5. Publish execution-facing Unit JSON documents that satisfy the Delivery Gates input schema and carry concrete project, Host/fixture, migration, generated-client, and command references.
6. Search related tests, Test Cards, Contract, and core Journey. Record `nearestExistingTest` and existing coverage.
7. Assign one `primaryLayer` for each risk. Select `ZERO/MODIFY/MERGE/REWRITE/ADD`. `ADD` requires `uncoveredRisk`, `nearestExistingTest`, `whyExistingCoverageInsufficient`, `expectedFailureMode`, and `primaryLayer`.
8. Form Test Change Set with exact commands, Scope (`FOCUSED/AFFECTED/FULL`), Execution Lane, and unrun risks. `JOURNEY_E2E` additionally requires `journeyRef/acceptanceId`, `seamRisk`, `whyLowerLayerInsufficient`, and `criticalSpec`; missing fields keep the item in `unrun` with its responsible stage.
9. Generate stable `testGovernanceId` and first revision `1` (continuations increment the current valid revision); Review binds the exact revision to `testGovernanceRef`.
10. Ensure consistency between Requirements, Workflow Plan, Units, design, Contract refs, Test Change Set, and each producer -> consumer -> readback chain and shared-file dependency edge.
11. Validate the AIDLC artifact contract and every execution-facing Unit schema with the read-only validators; resolve Unit refs against candidate files, and run Main Flow/domain checkers when their inputs are available. Record static, semantic, and unrun results separately. Defer governed execution-package preflight to Develop after authorization.
12. Persist capability references and write `unit-plan-review-ready`. Check the management Issue current plan, required Comment, durable knowledge, and design references; record the sync outcome in the Stage Result before recommending `rd-harness-review-change`.

## Test Governance Responsibility

按上述步骤形成 Test Change Set；`ADD`、第二层覆盖与 Journey E2E 分别按共享 Test Governance 准入。

## Human Checkpoints

| Decision | Criteria | Next Step |
| --- | --- | --- |
| `approved` | Unit boundaries and execution-facing artifacts valid | Record `unit-plan-review-ready`, enter Review |
| `revise` | Split, specs, or tasks need discussion | Continue Plan |
| `stop` | Current change planning stopped | Record reason & recovery conditions |

## Evaluation Invariants

- Plan 输出保持 candidate；Review 决定最终 `approvedScope`。
- 按内聚性、依赖、rollout 与（触发时的）独立审查切分；Test Intent、Test Change Set、Test Selection Result 保留 owner、revision、ref、validity。
- 执行上文 preflight、Fail-closed Checks 和验证命令；覆盖足够时用 `ZERO`，语义重叠时用 `MERGE`。

## Main Flow planning check

For new applicable revisions, apply [Domain Delivery Map](../references/domain-delivery-map.md).
Build cohesive domain delivery blocks and their dependency DAG from accepted
ownership. Map each task to a Unit, flow steps, exact paths, Test Intents and
completion evidence. Schedule foundation → backend behavior/persistence and
Interface → applicable frontend feature/page → seam integration. Identify final
cross-domain recovery/acceptance tasks; preserve technical dependencies.

New ABP Modules require `coffee.abp.new_ddd_module`; new/standardized Backoffice
CRUD requires `crud-dual-template-governor` and its native preflight. Inventory
all generated Auth/Gateway/Host/solution changes before Review. Route Touch and
non-CRUD surfaces through their actual UI/frontend Skills. Bind domain-map hash
in the Unit companion and run the checker with `--domains` and `--require-domains`.
Unaccepted ownership returns to Contract; scaffold defaults grant no deployment
or data-write authority. Backend-only tasks carry a frontend applicability reason.

Before producing Units, resolve [Main Flow applicability and accepted binding](../references/main-flow-contract.md). For an applicable new planning revision, missing/stale flow returns to [rd-harness-main-flow](../main-flow/SKILL.md) and the owning PM handoff. Preserve legacy authorized scopes.

Create `unit-flow-map.json` alongside the flow: map every actual execution Unit to supported step IDs, observable outcomes and source trace; support Units state which step they enable and why. Run the flow checker with `--plan`, then compare its Unit list against the Workflow Plan's complete unitRefs. Check every required step has an implementation owner and test/evidence plan, including failure/recovery; apply the preflight above to its Units. Technical dependency order may differ from business navigation order. Link the map and exact flow hash from the Workflow Plan and plan-ready review evidence; keep execution Unit JSON within its existing schema. Governed execution-package compilation remains a Develop action after authorization.

When consuming a technical supplement, follow the shared technical-supplement contract: record adoption/defer/reject for relevant recommendations, map adopted technical work to flow steps and Units, and resolve scope or Interface conflicts with PM/UI/Contract before authorizing affected work.
