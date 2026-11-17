---
name: rd-harness-main-flow
description: Build a versioned main flow, DDD domain overview, collaboration diagrams and annotated directory map from PM, UI and Contract. Map cross-role/page/Module outcomes to domain delivery tasks, Plan Units and evidence when planning could lose ownership or the end-to-end result.
---

# Main Flow

Create a navigable business goal for planning and acceptance. Reuse existing Journey paths and Test Card Business Flow Contracts. PM owns business facts, UI owns presentation, Contract owns Interface semantics; this artifact references them.

## Entry and scope

Read [Main Flow Contract](../references/main-flow-contract.md) when producing or consuming a flow. Resolve the Initiative using the existing RD manifest and decision projection.

- Apply at PM materialize handoff for workflows spanning roles, pages, or Modules where ordered results matter; also apply on explicit request.
- For LIGHT or a bounded local change, record `mainFlowApplicability=NOT_APPLICABLE` and the reason in its normal change record. Do not require an Initiative or a new approval just for this skill.
- Existing authorized plans retain their original scope. Introduce the mapping at the next applicable planning revision; do not silently invalidate historical approvals.

## Source-chain evidence

Apply [Contract Evidence by Stage](../references/contract-evidence.md) to each chain: resolve `CURRENT` foundations and define complete `TARGET` outputs. New source/test existence and execution evidence belong to Develop/Acceptance; retain `TARGET_NOT_IMPLEMENTED` and `NOT_RUN` until delivered.

For each cross-role, cross-Module, write, event, or query step, carry the
repository-relative producer, consumer, persisted result or readback, and test
path into the flow evidence. Include the applicable Host/Module, tenant or
permission boundary, and generated-client or frontend store path when the step
reaches a UI. Resolve the current framework sources from the backend `.csproj`
and `src/web/pnpm-workspace.yaml`/lockfile; the current checkout observes ABP
`10.0.2`, Vue `3.5.27`, Ant Design Vue `4.2.6`, and Pinia `3.0.4`.

Use `src/backend/host/backoffice-core/identity/backend.IdentityService/backendIdentityServiceModule.cs`,
`src/backend/services/Coffee.Order/src/Coffee.Order.HttpApi.Host/OrderHttpApiHostModule.cs`,
`src/backend/services/Coffee.Order/src/Coffee.Order.EntityFrameworkCore/EntityFrameworkCore/OrderEntityFrameworkCoreModule.cs`,
the actual application producer/handler, and the relevant frontend request,
store, composable, and generated-client test as source examples. A backend-only
step records its frontend applicability reason. Structural checker success does
not establish this chain; missing `CURRENT` evidence or incomplete `TARGET` definitions remain `BLOCKED` or `PARTIAL`
with an owner and recovery condition.

## Build

1. Read accepted PM skeleton, UI and Contract, plus the materialized PM candidate/current accepted input. Separate approval state from file existence. Store cross-repository refs as repository-relative coordinates with commit and content hashes; use `repo://` for path-valued step refs. Keep the source owner and approval binding.
2. Identify the user's starting condition and observable completion. Include setup/activation before participation when the accepted workflow requires it. Business reading order can differ from technical implementation dependencies.
3. Assign stable step IDs to role/action/result transitions. Branch where acquisition modes, permissions or outcomes differ; attach critical failures and recovery/return edges. Reference detailed AC rather than copying every rule into the diagram.
4. Record each step's UI state, Contract Interface, AC/Test Intent, readback and correlation identities. For every write, event, or query, name the producer, consumer, result/readback, and test path with their `CURRENT` or `TARGET` classification. A backend-only step may have no UI ref with an explicit explanation. Account for every AC either on steps or in an explicit non-visual coverage entry.
5. Generate `main-flow.input.json` and a readable `main-flow.md` under the Initiative's `main-flow/`. Use the portable source-reference contract, schema and companion plan mapping in the shared contract. Run the bundled checker with explicit product/management roots; render the diagram/table from the input. A checker pass proves structure and planning artifact bindings. Source snapshot hashes record provenance; review implementation through the Git starting commit and final diff against accepted PM/UI/Contract requirements.
6. Review the flow by walking one role's output into the next step's prerequisite, including failure and recovery. If observable behavior conflicts, return to PM/UI; engineering semantics return to Contract. Preserve source facts and log the discrepancy.

## Domain overview and delivery map

For applicable new planning revisions, follow [Domain Delivery Map](../references/domain-delivery-map.md).
Inspect accepted ownership and current code, separating domain, Module, Host and
frontend page composition. Produce `domain-map.input.json` and include domain,
collaboration, annotated directory and delivery-dependency views in `main-flow.md`.
Deliver the actual views in the handoff, rather than a checklist promising them.
When decisions or source refs are missing, still show a bounded candidate diagram
and annotated current/proposed directory view; mark unknowns and keep formal
hash binding and affected execution pending. Do not invent source refs or paths.
Mark CURRENT/PROPOSED/ACCEPTED and cite decisions; proposed ownership returns to
Contract before affected execution. Existing Identity or Administration folders
are implementation evidence, not a domain allocation rule.

Main Flow records ownership and seams; Plan adds tasks and Unit bindings. Include
backend/frontend applicability, data ownership, authoritative calculation owner,
new-versus-existing module placement and foundation Skill routing. Render the
views from their inputs and bind their hashes with the existing stage evidence.
Run the domain checker as specified in the shared contract; preserve legacy and
LIGHT applicability. An overview diagram grants no implementation authority.

## Technical points

When requested, or when a flow exposes a material implementation gap, apply the [technical supplement workflow](../references/main-flow-contract.md#technical-supplement). Investigate local implementations and accepted designs first, then consult relevant official sources under the current network permissions. Include the technical explanation in `main-flow.md`, with a maintained source, evidence and hashes.

Map each point to flow steps and verification needs. Separate implemented facts, accepted contracts, recommendations and unresolved decisions; route conflicts to their source owner. Select topics from the actual flow rather than requiring a fixed technology checklist. Supplemental research preserves the existing business and approval scope.

## Handoff

Before Plan, include the exact main-flow revision/hash in the existing PM materialized acceptance evidence. An already accepted PM may use an additive scope-bound acceptance record under the existing decision mechanism; do not invent a `main-flow-acceptance` decision type. Human approval is required only when the repository's existing stage checkpoint requires it.

Plan adds a companion mapping for every execution Unit. Review checks that all required steps are supported, every Unit contributes to a step, and each cross-module chain has resolved `CURRENT` foundations and complete `TARGET` definitions, including infrastructure/support work. Develop reports step progress with evidence; Acceptance follows the same step IDs and records unrun paths separately.

Record Stage Result and Checkpoint with applicability, input hashes, structural check, semantic findings, approval binding, next stage and synchronization status. Keep task permissions unchanged: the flow grants no implementation, runtime, external-write or release authorization.
