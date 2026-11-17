# Domain delivery map

Issue: https://github.com/66cafe/66cafe_development/issues/179

## Ownership and adoption

For applicable STANDARD Main Flows, derive a domain delivery map from accepted
PM/UI/Contract, architecture decisions and current code. Contract owns domain,
Interface and data ownership decisions; Main Flow provides the navigable view;
Plan owns task dependencies; Review binds the exact execution scope. This adds
no stage, approval type or authority to migrate product domains.

New applicable planning revisions consume this map. Existing authorized plans
keep their binding and record adoption at the next relevant revision. LIGHT
and bounded changes retain their normal applicability record. An absent legacy
map does not invalidate an earlier authorization.

Distinguish business context, code Module, deployment Host and frontend page.
Shared hosts and page composition can serve several Modules. Identify each
fact's owner from invariants and lifecycle, then inspect current implementation.
A directory name, authenticated account reference or UI menu does not establish
business ownership. Mark current placement and proposed changes separately;
route unresolved ownership to Contract before scheduling affected execution.

## Evidence required before a task is executable

Apply [Contract Evidence by Stage](contract-evidence.md): resolve `CURRENT` reuse foundations and bind complete `TARGET` definitions to scoped delivery tasks. New implementation/test file existence and execution evidence belong to Develop/Acceptance, with `TARGET_NOT_IMPLEMENTED` and `NOT_RUN` retained until delivered.

For each applicable concern, carry the source chain into its existing
`doneCriteria` and `evidenceRequired`, classified as CURRENT or TARGET: producer and consumer symbols, persisted
result or readback, owning `DbContext` and migration, Host/Module `[DependsOn]`
and ProjectReference edges, test Host/fixture and command, generated-client
source and consumer, and the shared-file owner/dependency edge. Record grounded
`NOT_APPLICABLE` reasons for other concerns. Keep these as references and
criteria in the existing map and Unit documents; do not create a second task
registry.

Resolve current framework sources from backend `.csproj` files and
`src/web/pnpm-workspace.yaml`/`src/web/pnpm-lock.yaml` on each revision. The
current checkout observes ABP `10.0.2`, Vue `3.5.27`, Ant Design Vue `4.2.6`,
and Pinia `3.0.4`. These observations support source selection and version
applicability review.

Useful implementation anchors include
`src/backend/host/backoffice-core/identity/backend.IdentityService/backendIdentityServiceModule.cs`,
`src/backend/host/backoffice-core/identity/backend.IdentityService/Data/IdentityServiceDataSeeder.cs`,
`src/backend/services/Coffee.Order/src/Coffee.Order.HttpApi.Host/OrderHttpApiHostModule.cs`,
`src/backend/services/Coffee.Order/src/Coffee.Order.EntityFrameworkCore/EntityFrameworkCore/OrderEntityFrameworkCoreModule.cs`,
`src/web/apps/backoffice-admin/src/store/auth.ts`,
`src/web/packages/stores/src/modules/access.ts`, and
`src/web/apps/backoffice-admin/src/api/request.generated-client.test.ts`,
alongside the actual application producer/handler and read model. The #245
review files
`.gos/rd/initiatives/member-level-growth-rewards/reviews/develop-preflight-repair.md`,
`.gos/rd/initiatives/member-level-growth-rewards/reviews/plan-v3-review.md`,
`.gos/rd/initiatives/member-level-growth-rewards/reviews/u06-host-gap-review-20260927.md`,
and
`.gos/rd/initiatives/member-level-growth-rewards/reviews/project-reference-gap2-stage-result.md`
are bounded examples for preflight path parsing, shared-file order, Host/project
gaps, and U02/U03 readback. Current code and current plan refs remain
authoritative.
Inspect the selected Host's existing DI chain and same-Host Module reuse before
planning a new Module, settings service, or timezone service; route a new
ownership boundary through Contract/architecture decision.

## Readable output

Extend `main-flow.md` with four views derived from the companion input:

1. Domain overview: responsibility, owned facts/invariants, CURRENT/PROPOSED/
   ACCEPTED status, source decisions and gaps between current and target layout.
2. Collaboration diagram: query/command/event edges, Interface, transaction
   owner and failure/recovery owner. Mark references versus local writes.
3. Annotated directory tree: backend layers, persistence, frontend features,
   page composition and Host assembly; identify existing/new/relocated paths.
4. Delivery DAG/table: domain task IDs, dependencies, Unit/flow-step refs,
   scaffold Skill, backend/frontend/integration outcomes and evidence criteria.

Backend-only domains explain frontend non-applicability. Frontend business
Adapters and state belong to features; auth/session/tenancy remain shared
capabilities. Pages may compose features. Identify server-authoritative rules
and the frontend's display/selection responsibility in the Interface review.

## Machine-readable companion

Store `domain-map.input.json` beside `main-flow.input.json`; keep business steps
in the existing input. All artifact refs resolve relative to the domain map;
code paths are repository-relative paths or allowed patterns. Proposed paths
may not exist yet. Schema/structural contract is implemented by
`.agents/skills/rd-harness-auto/main-flow/scripts/check_domain_map.py`.

Artifact refs use the [Portable Source Reference Contract](source-reference-contract.md):
repository-relative hashed bindings and `repo://product/...` / `repo://management/...`
step refs. Absolute persisted paths are invalid. Missing checkout, commit or source
returns `BLOCKED` / `NEEDS_CONTEXT`; a management snapshot is never a fallback.
Pinned repository refs bind the exact source bytes at their recorded commit.
For ordinary implementation sources, `sourceRefs[].sha256` records the inspected
snapshot as provenance; review subsequent changes through the Git starting commit
and final diff against accepted PM/UI/Contract requirements. Protected planning
inputs retain their existing authorization checks. Review resolves fragment meaning
and acceptance. Code patterns use repository-relative paths. Containment is
conservative: exact pattern equality or a literal directory prefix ending in `/**`;
a checker rejection for a more complex pattern returns to Plan to express narrower paths.

Root: `schemaVersion: 1`, `initiativeId`, `mainFlowSha256`, `sourceRefs`,
`domains`, `interactions`, `tasks`. Each hashed source ref records `repository`,
`path`, `commit`, and `sha256`; bind ownership sources and every task's Unit file.
Preserve original sources.

Domain: `id`, `status` (CURRENT/PROPOSED/ACCEPTED), `responsibility`, `facts`,
`invariants`, `decisionRefs`, `backendPaths`, `frontendPaths`, `hostRefs`.
Use `frontendNotApplicableReason` when frontend paths are empty. CURRENT means
observed placement; ACCEPTED requires an actual valid ownership decision.
Every `decisionRef` resolves to a file bound in `sourceRefs`; an ACCEPTED domain
also requires at least one decision reference. Plan task owners must be ACCEPTED.
Current observations can remain separate entries without tasks.

Interaction: `from`, `to`, `kind` (query/command/event), `contractRef`,
`failureOwner`, `recovery`. Domain IDs identify endpoints and failure owner.

Task: `id`, `domainId`, `unitRef`, `stepIds`, `phase`
(scaffold/backend/frontend/integration), `dependsOn`, `paths`, `skillRefs`,
`doneCriteria`, `testIntentRefs`, `evidenceRequired`. A candidate may have no
tasks. Plan fills the tasks and binds `domainMapSha256` in `unit-flow-map.json`.
Keep execution Unit JSON within its existing schema. Tasks refine Units and
do not create another authorization source or independent task registry.

`approvedScope.allowedPaths` is the Unit permission envelope. A task's `paths`
is an execution refinement, and the actual changed-file list is observed
evidence; each is recorded separately in the existing task/checkpoint/Stage
Result. A task refinement stays inside `allowedPaths` and cannot grant a new
path. A path escape, new task, ownership change, or semantic map change routes
to Review under the [Initiative Contract](initiative-contract.md). Mechanical
serialization or formatting changes preserve the existing semantic binding and
can continue under the existing authorization;
every exact `planRef` binding never auto-rebinds. A progress-only revision/ref
mistake is repaired by restoring the protected reference and recording progress
in Stage Result.

## Planning and checks

Plan creates cohesive domain delivery blocks with explicit prerequisites:
scaffold when required, backend behavior/persistence, published Interface,
frontend consumption when applicable, and integration/recovery verification.
Bind tasks to approved Test Intents and the Test Change Set. Do not manufacture
tests for each file. A support task has one accountable domain and names the
other domains it enables in its completion criteria.

Before Unit authorization, check CURRENT foundation sources and complete TARGET
chain, project, migration, test Host/fixture and generated-client definitions,
plus the shared-file DAG. Missing CURRENT evidence, incomplete TARGET definitions,
unbound delivery tasks or unsafe shared-file ownership remain `BLOCKED` or
`PARTIAL` with an owner and recovery condition. TARGET producers precede their
consumers; execution prerequisites resolve at Develop before the consuming command.

Within one domain, the checker requires transitive phase dependencies from
scaffold to backend, backend to frontend, and applicable backend/frontend work
to integration. An independent task may set a non-empty
`dependencyExceptionReason`; Review records the reason and performs the manual
dependency check before authorization.

```bash
uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_domain_map.py \
  <domain-map> \
  --main-flow <flow> \
  --plan <unit-map> \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"
uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py \
  <flow> \
  --plan <unit-map> \
  --domains <domain-map> \
  --require-domains \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"
```

Run the second command for new applicable Plan/Review revisions and their
Develop preflight. Bind flow, domain map and Unit map hashes to the existing
planning evidence/authorization. Review compares the actual Workflow Plan Unit
inventory, task paths with approvedScope, and source acceptance separately.
The checker verifies structure, hashes, references, coverage and task DAG;
it cannot approve ownership, prove semantic completeness or runtime behavior.
Use the existing AIDLC artifact validator and candidate path-binding check for
path-parseability and scope checks, then record source-semantic and runtime
checks separately. Governed execution-package compilation occurs in Develop
after authorization.

## Foundation routing

| Trigger | Capability | Preconditions / completion |
| --- | --- | --- |
| New ABP DDD Module | `coffee.abp.new_ddd_module` | Accepted ownership, target Module/Host choice, complete patch path inventory in Unit and approvedScope; scaffold/build/registration evidence |
| Existing ABP Module | Inspect first; use `coffee.abp.inspect_ddd_module`, harden/verify when relevant | Reuse current implementation; migration and hardening stay within reviewed scope |
| Backoffice CRUD creation/standardization | `crud-dual-template-governor` | Run native `crud:preflight`; keep active Initiative governed; resolve list/tree anchor and page contract before executor |
| Touch or non-CRUD page | Applicable UI/frontend Skill from capability matrix | Consume accepted UI, frontend rules and feature/page composition; no forced CRUD archetype |

Resolve actual installed Skill/script paths before use. ABP scaffold may alter
solution, profiles, Auth, Gateway and Host configuration; inventory these before
execution. Its defaults do not decide whether a new deployment is required.
Frontend OIDC scopes/client setup require separately mapped tasks when needed.
Missing capability or an out-of-scope patch returns to Review with exact paths;
do not silently replace the governed scaffold with ad-hoc file creation.
Scaffold build success is `SCAFFOLD_READY`, not business completion. Runtime,
data migration application, Browser and E2E retain existing authorization gates.

## Develop task loop and progress

Use the approved map as the TODO view. Pick a dependency-ready task and finish
one cohesive domain block before switching; record completed work, dependency
or blocker as the switch reason. Preserve the technical DAG and accepted
Interface contracts. Integrate seams as providers become ready, then perform
final main-flow verification. A blocked block does not prevent independent,
dependency-ready work already inside authorization.

For each task, record in the existing Develop checkpoint/result: `taskId`,
`domainId`, `unitRef`, `stepIds`, map hash, status, evidence refs, selected/run/
unrun checks and blocker/recovery. Use TODO/IN_PROGRESS/BLOCKED/PARTIAL/DONE;
record SCAFFOLD_READY as a milestone, not a domain verdict. Mark DONE only when
that task's completion criteria and evidence are satisfied. Domain summaries
derive from tasks; whole-flow acceptance also requires cross-domain evidence.
Keep this progress outside the immutable planning input so evidence updates do
not silently rewrite authorized planning hashes.

| Failure | Route |
| --- | --- |
| Ownership is proposed or conflicts with accepted Contract | Contract / architecture-direction for affected work |
| Map/source/Unit meaning drifts, paths escape scope, new task is needed | Plan/Review; fresh exact authorization follows only when the semantic scope changes |
| Required scaffold cannot run | Record failure and reviewed recovery; no guessed command or skipped gate |
| Only scaffold, mocked seam or component evidence exists | PARTIAL with missing evidence layer and owner |
| Server-authoritative behavior reimplemented in UI | Contract/implementation review; retain display-only responsibilities |
| Legacy plan / LIGHT | Preserve original binding / bounded change record; no new artifact gate retroactively |

Acceptance consumes both task evidence and the original observable flow,
including failures/recovery. Record missing Browser/E2E authorization as unrun;
module completion never upgrades missing final evidence to PASS.
