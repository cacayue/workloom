---
name: rd-harness-contract
description: Contract Skill for forming API/Event/DTO semantics, state transitions, and test intents (Contract Batch) per Delivery Slice.
---

# Contract Skill (rd-harness-contract)

## Shared Contracts

Read [Initiative Contract](../references/initiative-contract.md), [AIDLC Stage Contract](../references/aidlc-stage-contract.md), [Capability Contract](../references/capability-contract.md), [Test Governance](../references/test-governance.md), and [跨仓研发文档同步](../references/management-documentation.md) before execution. Record outcomes with [Stage Result](../templates/stage-result.md), [Human Decision](../templates/decision.md), and [Execution Checkpoint](../templates/checkpoint.md).

## Necessary Inputs

- `pm-acceptance(mode=skeleton): approved` and `ui-acceptance: approved`.
- Epic/Story skeleton, Journey, Slice Acceptance, screen-state matrix, and UI trace.
- Existing API, Event, DTO, permissions, state machine, error semantics, and Module evidence.
- Cross-module calls, data ownership, compatibility, and migration constraints.
- Applicable Agent Task Card (or `missingTestCard` indication).

## Framework and code evidence

Resolve framework versions from the current repository sources on every run. The
current checkout records ABP `10.0.2` in
`src/backend/host/backoffice-core/identity/backend.IdentityService/backend.IdentityService.csproj`
and its test project, and the frontend workspace currently resolves Vue
`3.5.27`, Ant Design Vue `4.2.6`, and Pinia `3.0.4` in
`src/web/pnpm-workspace.yaml` and `src/web/pnpm-lock.yaml`. These values are
observations that guide the investigation; they are not version gates.

| Concern | Evidence anchors to inspect | Contract evidence to retain |
| --- | --- | --- |
| ABP Host and Module composition | `src/backend/host/backoffice-core/identity/backend.IdentityService/backendIdentityServiceModule.cs` (`[DependsOn]`, `ConfigureServices`), `src/backend/services/Coffee.Order/src/Coffee.Order.HttpApi.Host/OrderHttpApiHostModule.cs` (`[DependsOn]`), `src/backend/services/Coffee.Order/src/Coffee.Order.EntityFrameworkCore/EntityFrameworkCore/OrderEntityFrameworkCoreModule.cs` (`AddAbpDbContext`) | Same-Host reuse check, actual owning Module, Host assembly, dependency edge, and DI registration |
| Tenant, settings, permissions, UoW, events, repositories | `src/backend/host/backoffice-core/identity/backend.IdentityService/Data/IdentityServiceDataSeeder.cs` (`ICurrentTenant`, permission repository), `src/backend/services/Coffee.Order/src/Coffee.Order.Application/Offers/OfferResolutionAppService.cs`, Host/EFCore modules | Owner, tenant boundary, UoW boundary, event publisher/handler, repository and read model |
| Vue, Ant Design Vue, Pinia | `src/web/apps/backoffice-admin/src/api/request.ts`, `src/web/apps/backoffice-admin/src/store/auth.ts`, `src/web/packages/stores/src/modules/access.ts`, `src/web/apps/touch-console/src/features/ordering/composables/useStoreSelection.ts` | Existing page/component/composable/store owner, lifecycle/reset path, and package source |
| Generated client and test host | `src/web/packages/api-client/src/generated/**`, `src/web/apps/backoffice-admin/src/api/request.generated-client.test.ts`, `src/backend/host/backoffice-core/identity/backend.IdentityService.Tests/IdentityServiceIntegrationTestBase.cs` | Generated source/spec, consumer, test Host/fixture, command, and readback assertion |

Use the closest same-category implementation as the reuse baseline. A technical
recommendation records the file, symbol, real call chain, applicable framework
version source, reuse point, minimum change, and observable verification.
For ABP behavior, inspect the selected Host's existing `[DependsOn]`,
ProjectReferences, and DI chain before proposing a new Module, settings service,
or timezone service. A new Module or service requires a resolved ownership and
architecture decision after the existing Host path is shown insufficient.

## Stage-appropriate contract evidence

Apply [Contract Evidence by Stage](../references/contract-evidence.md). Resolve
existing reuse foundations from current source and classify every applicable
producer, consumer, persistence/readback, migration, generated client and
observing test path as `CURRENT` or `TARGET`.

- `CURRENT` evidence names readable files/symbols, the actual Host/Module and
  framework versions, persisted/query results and existing observing fixtures.
- `TARGET` evidence defines the owning Module, inputs/outputs, state/permission,
  error/idempotency/concurrency and recovery semantics, persisted result/query,
  Test Intent and proposed source/test paths. Front/backend must be able to
  implement independently from these definitions and the cited reuse foundation.
- Existing `.csproj`, Host/DI, DbContext, fixture and client-generation entry
  points used for reuse must be locatable. New counterparts are scoped planned
  outputs with explicit owners and dependencies.

New source, migrations, generated clients and tests may remain
`TARGET_NOT_IMPLEMENTED` at Contract acceptance. Actual implementation and
selected execution evidence are delivered and verified in Develop/Acceptance.
Incomplete target definitions or unresolved current reuse facts keep the
applicable Batch `BLOCKED`; record grounded `NOT_APPLICABLE` reasons for
inapplicable concerns.

## Fail-closed Checks

- Missing accepted UI or PM skeleton artifacts -> BLOCKED.
- Architectural STOP triggers hit without Human owner's `architecture-direction` -> BLOCKED.
- Unresolved semantic drift -> BLOCKED.
- A proposed Interface/Event without a complete CURRENT/TARGET producer, consumer, readback and observing Test Intent/path definition -> BLOCKED.
- A CURRENT Host/fixture/ProjectReference/migration/client reuse claim without a readable source, or a TARGET counterpart without an owner, delivery path and dependency -> BLOCKED; record grounded `NOT_APPLICABLE` reasons for other slices.

## Planned Capability Table

| Requirement | Skill ref | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `qiushi::investigation-first` | Investigating existing contracts & consumers | ref, code, and specs readable | Contract built-in fact matrix | 1 | `NEEDS_CONTEXT` |
| `required` | `ecc::api-design` | Defining HTTP/Event/DTO semantics | ref & Slice Acceptance complete | Repo existing Interface patterns | 1 | `BLOCKED` |
| `required` | `architecture::ddd-context-mapper` | Deciding Module, data ownership & cross-module | ref & Modules locatable | Form arch issue & ask `architecture-direction` | 1 | `BLOCKED` |
| `conditional` | `coffee.abp.inspect_ddd_module` | Contract Batch involves ABP Module | ref & target Module readable | Read backend rules & existing structure | 1 | `BLOCKED` |
| `conditional` | `architecture::abp-compliance-analyzer` | New or changed ABP layer/dependency | ref & design draft complete | Form ABP concern & ask human direction | 1 | `BLOCKED` |

## Imperative Steps

1. Select a Delivery Slice. Reverse-engineer commands, queries, events, and data fields from Slice Acceptance, Story/Journey, and UI states.
   Consume UI entry/action/result/return paths and configuration-to-observable mappings. Resolve named non-visual verifications and pending field/Module ownership. For configurable templates, define content, optional regions, and permitted skin Interfaces without treating Pen similarity as implementation evidence. Return changes to observable behavior to PM/UI before accepting conflicting Contract semantics.
2. Investigate existing Modules, Interfaces, consumers, and persistence facts; record exact file/symbol refs and the current framework-version sources; tag for reuse, extend, or add.
3. Define HTTP API, Event, DTO, permission, tenant, error, idempotency, concurrency, Host/Module, UoW, repository, migration, and generated-client semantics.
4. Define state transitions, preconditions, failure paths, retry, and compensation behaviors.
5. Apply Test Governance profile from `00-suite-architecture.md`: Contract owns Test Intent for new behavior/changes/business clarification.
6. Generate Test Intent: record stable ID, current governance `revision`, `businessFactOwner`, `stageOwner`, `basisType`, `basisRef`, scenario, risk, expected outcome, `primaryLayer`, and existing coverage refs. If outcome unclear, return `NEEDS_CONTEXT`.
7. Form Contract Batch for the slice (API, Event, DTO, permission, states, errors, examples, Test Intent matrix). Share interfaces with versioned refs and attach classified CURRENT source evidence and complete TARGET producer -> consumer -> readback/test definitions.
8. Establish Story/UI state -> Contract Batch -> Interface ref -> Test Intent trace matrix.
9. Evaluate Architecture STOP conditions. If triggered, halt and request `architecture-direction`.
10. Upon resolving architecture direction, verify Contract Batch and Test Intents.
11. Persist capability results and record `contract-acceptance`. Check the management Issue current plan, required Comment, durable knowledge, and design references; record the sync outcome in the Stage Result before recommending `rd-harness-pm` (materialize mode).

## Test Governance Responsibility

- Owner of Test Intent for new behaviors, contract changes, and business expectation clarifications.
- Ensure Test Intents are traceable to business risk, owner fields, current governance `revision`, and include `primaryLayer`.
- A second layer requires both `independentSignal` and `whyPrimaryLayerInsufficient`.

## Architectural STOP Conditions (Six Classes)

Halt and require `architecture-direction` if:
1. Module or data ownership changes.
2. New cross-module synchronous writes or distributed transactions.
3. Authentication, authorization, or trust boundary changes.
4. Breaking API, Event, or schema changes.
5. New infrastructure or deployment units introduced.
6. Irreversible data migrations.

## Human Checkpoints

| Decision | Criteria | Next Step |
| --- | --- | --- |
| `approved` | Front/Backend can independently build/test based on Contract Batch | Enter PM `materialize` |
| `revise` | Data, state, permission, or error semantics need adjustment | Continue Contract, sync PM/UI refs |
| `stop` | Current contract direction stopped | Record reason & recovery conditions |

## Evaluation Invariants

- One Delivery Slice equals exactly one Contract Batch; shared Interfaces have one versioned ref.
- Every Interface has a consumer, owner, and failure semantics.
- Every Interface/Event has a complete classified producer, consumer, persisted/query result and observing Test Intent/path. CURRENT claims resolve to source; TARGET definitions name planned outputs and owners. New implementation files may be absent before Develop; execution remains explicitly NOT_RUN until performed.
- UI key states trace back to Interface results or local state rules.
- Each Test Intent has a business basis, expected result, and `primaryLayer`.
- If missing Test Card, record `missingTestCard` and return `NEEDS_CONTEXT`.
- Missing business expectations lead to `NEEDS_CONTEXT`.
- High-impact architectural changes strictly trigger STOP and recover after `architecture-direction`.

## Main Flow source handoff

Provide PM/[Main Flow](../main-flow/SKILL.md) with entry/action/result/readback and correlation identities for cross-Module handoffs, plus failure/retry outcomes and non-visual Test Intents. Reuse existing Interface definitions and AC mappings. Treat business navigation order separately from technical transaction/dependency order; return contradictions to the original fact owner. Full flow assembly occurs during PM materialize after valid UI/Contract acceptance.

## Permission changes

Record each changed permission code, definition owner, deciding services and tenancy side. Identify menu and API-only consumers separately. See [consumer and menu checks](../../../../docs2/handbook/standards/backoffice-permission-menu-chain.md#p1-check-the-consumer-before-the-grant).
