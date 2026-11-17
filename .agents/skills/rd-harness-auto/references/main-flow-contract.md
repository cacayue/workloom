# Main Flow Contract

## Ownership and lifecycle

Main Flow is a derived PM→Plan handoff artifact for applicable STANDARD initiatives. It connects user-observable outcomes across PM/UI/Contract. There is no new RD stage enum or decision type. The existing PM materialized acceptance binds its revision and SHA; Plan/Review retain existing authorization gates.

Default location: `.gos/rd/aidlc-docs/initiatives/<id>/main-flow/`. Output `main-flow.input.json`, readable `main-flow.md`, and during Plan `unit-flow-map.json`. References remain at their original owner paths, including management UI assets. Do not copy design assets into a second authority.

Source changes are reported with their impacted steps and compared under the
[Initiative Contract](initiative-contract.md). Semantic source changes return
to the source owner and require the affected planning review; mechanical
serialization or formatting changes can preserve the binding and continue
under the existing authorization. Every exact plan/ref binding retains its byte
integrity check and never auto-rebinds. An equivalent source-path relocation
also needs hash/ref verification.

## Input version 1

Root fields:

- `schemaVersion: 1`, `initiativeId`, positive integer `revision`, and `goal` (the accepted user outcome this flow delivers).
- `sourceRefs`: hashed repository bindings `{kind, repository, path, commit, sha256}`. `pm` points to the structured materialized input; `ui` points to its existing accepted approval/manifest; `contract` points to its accepted content manifest/evidence. All three kinds are required. Use the [Portable Source Reference Contract](source-reference-contract.md); persisted absolute paths are invalid. A missing checkout, commit or source keeps the flow `BLOCKED` / `NEEDS_CONTEXT`; the checker fails closed instead of substituting a management snapshot. The checker verifies pinned bytes; the executing skill verifies active acceptance and referenced assets.
- `startIds`, `terminalIds`: nonempty stable step ID arrays.
- `steps`: `{id, role, entry, action, result, next, acRefs, uiRefs, contractRefs, testIntentRefs, readback, identityRefs, uiNotApplicableReason?, identityNotApplicableReason?}`. `next` contains `{to, condition}`; terminal steps have no next edges. A return/retry loop is allowed when a terminal remains reachable. Steps need nonempty `identityRefs` for cross-step facts, or a specific `identityNotApplicableReason` for a stateless/local action.
- `nonVisualCoverage`: `{acRef, reason, contractRef, testIntentRef}` entries for AC verification that has no meaningful user-flow node.

IDs are stable across revisions; deleted IDs remain traceable in the revision's change note. Use explicit terminal outcomes for success and meaningful stop/failure states. Do not promise exactly-once user observation when only a server-side fact is provable.

Readable view: show source revisions/approval status, an ordered Mermaid diagram (or table), then step/role/entry/action/result/next/AC/UI/Contract/Test/readback rows. Distinguish business navigation order from Unit scheduling. Mark samples as design/test examples. Detailed product rules stay in the PM input.

### Acceptance progress view

For a Main-Flow-bound STANDARD acceptance, derive the progress view from the accepted
graph plus the current phase's Test Selection Result. Preserve actual IDs, conditions,
normal/failure/recovery edges and identity continuity; never hard-code one initiative's
step count. Keep the accepted flow source immutable while updating the result view.

Use the user's language and a Mermaid `flowchart TD`. Label each node with its step ID,
status marker, business action and a short observed result or missing prerequisite.
Legend: 🟢 selected assertions evidenced; 🟡 partial necessary coverage; 🔴 prerequisite,
product or evidence blocker (state which); ⚪ NOT_RUN in this phase. Explicitly list
NOT_AUTHORIZED items and their authorization boundary. Colors are reading aids, not
additional verdict enums. A node's color cannot hide required unselected branches.

An illustrative pattern (replace with the actual accepted graph and evidence):

```mermaid
flowchart TD
    A["01 🟢 配置发布<br/>本阶段发布读回通过"]
    B["02 🟡 参与判断<br/>正常分支有证据；恢复待测"]
    C["03 🔴 奖励受理<br/>缺少可信资格前置"]
    A --> B
    B -->|资格成立| C
    B -->|原因与重新操作| B
```

Follow the diagram with a row per actual flow step/required branch: Test Intent refs,
local evidence, live runtime/Browser evidence, remaining checks, result/owner/recovery.
Then state current versus historical check results and the latest blocker/next action.
Scope the diagram to the named phase: module tests cannot color an unrun live path green;
DOM state cannot prove complete-window health. A proven rejection branch remains valid
while the normal positive path is blocked. Reference one maintained execution record
from the test plan/card and Stage Result; do not maintain independent status ledgers.

## Unit companion mapping

New applicable STANDARD planning revisions also consume [Domain Delivery Map](domain-delivery-map.md): domain ownership, collaboration/transaction seams, annotated backend/frontend directories, foundation routing and dependency-ordered tasks. `domain-map.input.json` is a derived companion, with an exact `domainMapSha256` binding in `unit-flow-map.json`; it references accepted Contract decisions and existing Units. Legacy plans adopt it at their next relevant revision. Use `--domains <path> --require-domains` with the checker for new bound plans; the original flow-only and legacy `--plan` checks remain supported.

`unit-flow-map.json` has `mainFlowSha256` and `units: [{unitRef, stepIds, kind: business|support, reason?}]`. Each unitRef resolves to an execution Unit file validated against the repository `aidlc-execution-unit.schema.json`, with matching Initiative and unique unitId; support Units explain the dependency they enable. Keep this in a companion artifact and reference it from the Workflow Plan/Review; do not add unsupported fields to execution Unit JSON schemas.

Every planned Unit appears once; every step is supported by at least one Unit. Review compares the companion list with the actual workflowPlan/unitRefs inventory; a self-reported list alone cannot detect an omitted Unit. Several Units may implement one step and one Unit may support several steps. Implementation order is governed by technical dependencies, not by diagram position.

## Checks and their limits

From the target product repository root (use the locked Delivery Gates environment for `jsonschema`):

```bash
uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py \
  <main-flow.input.json> \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"
uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py \
  <main-flow.input.json> \
  --plan <unit-flow-map.json> \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"
```

The checker validates pinned source bytes, repository-qualified UI/Contract refs, required fields, unique IDs, graph reachability, terminal reachability, AC coverage against PM, and optional Unit mapping/path/hash consistency. It does not grant acceptance, prove API availability, verify permissions semantically, check that a cited Test Intent exists in every external format, or prove runtime success. Existing artifact validators remain required.

For historical artifacts, generate a review candidate with `migrate_main_flow_refs.py`; update the flow, Domain Map, Unit Map and related acceptance bindings as one reviewed revision. Do not edit an approved artifact in place.

Semantic Review checks: predecessor result satisfies successor entry; identities and versions survive handoffs; failed operations have observable outcomes and valid returns; setup/configuration reaches the consuming UI; no extra business behavior; non-visual AC assignments have a real test owner. Review uses the original PM/UI/Contract, not only flow labels.

## Stage consumption

| Stage | Responsibility |
| --- | --- |
| PM materialize | Build candidate after valid skeleton/UI/Contract; include exact flow ref/hash in materialized acceptance evidence. PM approval and flow confirmation share the existing checkpoint. |
| Plan | Resolve applicability; consume accepted binding, preserve source hashes, map all Units and steps, identify missing outcomes before requesting plan review. |
| Review | Validate structure plus semantic continuity and actual Unit inventory; block unresolved missing steps, unsupported scope or stale source bindings before development authorization. |
| Develop | Consume approved map; record step evidence/partial/unrun; local fixes within scope preserve binding, behavior changes return to source and Plan/Review. |
| Acceptance | Walk approved steps and branches with available evidence; report unrun/blocked distinctly. Choose test layers and Browser/E2E execution under existing Test Governance permissions. |

For simple changes, applicability with reason is sufficient. For legacy approved plans, apply on the next relevant revision and record the transition. Skill instructions are an agent workflow gate; this checker is not automatically installed in CI or the execution-package compiler.

## Technical supplement

Use this mode for requested technical explanations or material implementation gaps. Keep ordinary flow creation lightweight when accepted Contract references already explain the relevant mechanism.

### Research and explanation

1. Identify technical questions from actual flow steps: for example trigger semantics, lifecycle transitions, consistency/recovery, or configurable presentation. These are examples, not mandatory modules or architecture choices.
2. Search local accepted PM/UI/Contract, architecture records, source/config and reusable implementations first. Record exact paths and content hashes (or an applicable immutable revision), search scope, what can be reused and what remains unknown. An index hit, reserved DTO field or similarly named implementation alone does not establish shipped capability.
3. After local research, use available web tools for relevant official documentation or primary technical sources. Record direct URLs, access date and applicable versions; distinguish general practice from local compatibility. Honor explicit offline constraints. Tool/network failure leaves an identified research gap and recovery action; it does not prevent delivering completed local findings.
4. For each technical point, explain the local baseline, recommended approach and rationale, owning Module/Interface, supported step IDs, failure/recovery behavior and AC/Test Intent references or a verification gap for Plan. Use a state table or diagram where useful. Do not select new dependencies or universal plugin/scheduler abstractions solely because an example mentioned them.
5. Label conclusions as implemented evidence, accepted contract, research recommendation or unresolved decision. New behavior returns to PM, Interface/ownership changes to Contract, visual changes to UI. Existing authorization only covers its stated scope; new research never silently overrides an accepted source.

### Artifacts and binding

- Maintain the technical prose in `technical-notes.input.md` under the flow directory and include it as a clearly marked technical section in `main-flow.md`. The business section continues to derive from `main-flow.input.json`; regenerate each section from its own source instead of editing only the assembled view.
- Record local source snapshots, web sources/date/version, search limitations and unresolved questions in `technical-research-evidence.json` or the Initiative's existing equivalent evidence artifact. This is research evidence, not a new governance object.
- Add exact technical source/evidence refs and SHA256 plus the assembled view SHA256 to the existing acceptance evidence. Compare the included section against its source and verify these hashes. No new decision type is introduced. Technical-only changes can preserve business step IDs/revision while revising the supplement binding; changed business semantics require source review and an affected flow revision.
- `check_main_flow.py` validates the business input, optional Unit map and domain companion supplied through `--domains`; `--require-domains` requires that companion for new bound plans. Technical source inclusion, research provenance, supplemental hashes, compatibility and decision status require explicit checks and semantic review.

### Stage consumption

PM materialize records the supplement's applicability, exact binding and source-owner questions alongside the flow. Plan distinguishes accepted constraints from recommendations; record adoption, deferral or rejection of relevant recommendations, map adopted work to steps/Units and identify needed validation. Review checks that unresolved decisions affecting a Unit are resolved before its development authorization, source/version claims remain valid, and research has not introduced unsupported scope. Harmless deferred recommendations can remain visible without blocking unrelated work. Record results and remaining questions in the Stage Result/Checkpoint.
