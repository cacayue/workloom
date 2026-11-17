---
name: rd-harness-ui
description: Select Path A or Path B and turn accepted PM artifacts into a reviewed, traceable OpenPencil UI baseline. Use structured OpenPencil by default for every UI path and activate Stitch only after an explicit Human request with scoped authorization.
---

# UI Skill (rd-harness-ui)

## Shared Contracts

Read [Initiative Contract](../references/initiative-contract.md), [AIDLC Stage Contract](../references/aidlc-stage-contract.md), [Capability Contract](../references/capability-contract.md), [Test Governance](../references/test-governance.md), and [跨仓研发文档同步](../references/management-documentation.md) before execution. Record outcomes with [Stage Result](../templates/stage-result.md), [Human Decision](../templates/decision.md), and [Execution Checkpoint](../templates/checkpoint.md).

## Necessary Inputs

- Resolve the management repository from the Issue/configuration and read its
  design-output policy before generating assets. Record the owning feature
  Issue and its canonical design directory; child tasks reference that directory
  unless their contract explicitly assigns independent design ownership.
- For managed designs, persist editable assets and previews in that management
  directory. Product `.gos` holds the engineering handoff and cross-repository
  refs, not a second editable design source. Missing ownership is `NEEDS_CONTEXT`.
- Validate UI input admission using the shared AIDLC Stage Contract. Read `pm-acceptance.outcome: approved`, `mode: skeleton`, and its `pmRef` from the rebuilt decision log. An inception registration is sufficient; Workflow Plan and execution Units are later outputs.
- Read the Epic/Story skeleton, Journey, Slice Acceptance, roles, and permissions.
- Read repository `DESIGN.md`, frontend standards, current surfaces, and design-system evidence.
- Select `path: A` for ordinary or mature-pattern UI; select `path: B` for a new Module, dashboard, information architecture, complex workflow, or large redesign. Record the rationale.
- Record `pencil.executionMode: structured`, `pencil.route: open-pencil-cli` or `pencil.route: open-pencil-mcp`, and `pencil.agentModeAuthorized: false` for the default route.
- Export project previews from the verified desktop document ID using the [desktop preview workflow](../../../../docs2/handbook/workflows/ui-design.md#桌面预览导出).
- Read an optional `stitch-exploration-request`. Activate Stitch only when the Human owner explicitly requests it for the current Initiative and Issue.

## Frontend framework and implementation evidence

Resolve package versions from the current workspace on each run. The current
checkout observes Vue `3.5.27`, Ant Design Vue `4.2.6`, and Pinia `3.0.4` in
`src/web/pnpm-workspace.yaml` and `src/web/pnpm-lock.yaml`; these values are
source evidence rather than new gates. Inspect the target app's router/page,
same-category component or form/table, validation and lifecycle, and the
closest existing request/store/composable implementation before proposing UI
work.

For backoffice surfaces, use `src/web/apps/backoffice-admin/src/api/request.ts`,
`src/web/apps/backoffice-admin/src/api/request.generated-client.test.ts`,
`src/web/apps/backoffice-admin/src/store/auth.ts`,
`src/web/packages/stores/src/modules/access.ts`, and
`src/web/packages/api-client/src/generated/**` as applicable evidence anchors.
Touch surfaces use their feature composables and stores. Record the actual
page/component/composable/store owner, lifecycle/reset path, generated client
or transport, server readback when applicable, and affected test. Visual
approval alone does not establish API, state, or recovery behavior.

## Fail-closed Checks

- Missing `pm-acceptance(mode=skeleton)` or incomplete PM Skeleton -> `BLOCKED`.
- Missing Path A/B selection or rationale -> `NEEDS_CONTEXT`.
- Path A and Path B proceed with structured OpenPencil when no `stitch-exploration-request` exists.
- A missing Stitch request records every Stitch Capability as `NOT_APPLICABLE`; do not run Stitch preflight.
- A present Stitch request with unavailable MCP, unresolved `projectId`, unreadable inputs, or unclear read/write scope -> `BLOCKED` before Stitch activation.
- Any Stitch write without an active `stitch-write-authorization` bound to the current Initiative, Issue, project, operations, and refs -> `BLOCKED`.
- A Pen Agent Mode command outside the authorized route records `faultClass: WRONG_AGENT_ROUTE` and `consumedAttempt: false`, then resumes with structured OpenPencil.
- Missing state owner, lifecycle/reset path, generated-client or transport evidence, or affected test for a behavior-bearing surface -> `BLOCKED`.

## Design workflow

按场景选用[产品动效](../references/design-techniques.md#product-motion)、[从 HTML 提取交互](../references/design-techniques.md#interaction-extraction)或[双色品牌插画](../references/design-techniques.md#two-colour-illustration)。对客设计借鉴了外部素材时，[对照候选与来源](../references/design-techniques.md#reference-overlap)。将采用的部分交给开发。

Before creating or revising a storyboard, interaction handoff, or OpenPencil artifact, read and apply [Journey, state, and visual review](references/journey-state-review.md), including when rendering is unavailable or outside scope. The handoff names the actual containers, fixed/configurable/optional regions, per-action state changes, and versioned preview paths. Use the same review for both paths and capability fallbacks. Keep task-specific decisions in the Initiative handoff.

## Path Selection

For Backoffice modal actions, apply the [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract) in the existing screen/state trace. Identify task-wide versus field-local actions, the owning container, per-state hierarchy/availability/outcomes, content scrolling and narrow/long-label behavior. Pass the applicable scenarios and contract ref to Plan/Develop; keep product-specific placement choices in the accepted design.

### Path A — ordinary or mature-pattern UI

Use Path A for CRUD, Form, Table, Settings, Detail Page, and small extensions of established product patterns.

1. Read the target product repository, approved visual contracts, current package sources, and a same-category page/component/form/table/modal/validation/router implementation.
2. Use structured `open-pencil` to produce the OpenPencil Candidate and preview.
3. Run design review.
4. Stop for Human Design Approval.
5. Pin the approved `.fig`, preview, interaction contract, and evidence as `uiRef`.

Record `path: A` and `exploration.tool: open-pencil`. A manual Stitch request may add bounded exploration without changing the formal OpenPencil Candidate route.

### Path B — complex or new UI

Use Path B for dashboards, new Modules, new information architecture, complex workflows, and large redesigns.

1. Use structured `open-pencil` to produce a bounded direction proposal after inspecting the target page, state owner, generated client/transport, and readback path. Default to one coherent proposal; follow an explicit Human request for multiple alternatives and compare only meaningful unresolved choices. Persist evidence refs.
2. When a `stitch-exploration-request` exists, complete Stitch capability/scope preflight and obtain write authorization before any Stitch write.
3. If the request and authorization checks pass, add the bounded Stitch exploration to the same direction set and persist its evidence refs.
4. Reuse a valid Human Direction Selection for the same scope; otherwise stop for that decision and record its ref. A selected direction on another Surface or journey grants no broader approval.
5. Use structured `open-pencil` to produce the selected formal OpenPencil Candidate and preview.
6. Run design review and stop for Human Design Approval.
7. Pin the approved `.fig`, preview, interaction contract, and evidence as `uiRef`.

Record `path: B` and `exploration.tool: open-pencil` by default. When Stitch was explicitly requested, record `exploration.tool: [open-pencil, stitch]` and the request ref. Keep direction selection and design approval as separate Human checkpoints.

## Optional Stitch

When explicitly requested, read [Stitch request and authorization](references/stitch-authorization.md) before activating its capabilities. Reuse a valid scoped authorization already given in this session; request only missing scope.

## Stitch Write Authorization

Require this decision before every Stitch write boundary:

```yaml
decisionType: stitch-write-authorization
outcome: approved
initiativeId: <initiative-id>
issueRef: <github-issue-url>
projectId: <stitch-project-id>
permittedOperations:
  - <generate|upload|manage-design-system|code-to-design>
inputRefs:
  - <canonical-source-ref>
outputRefs:
  - <expected-evidence-ref>
recovery: <replay-or-restore-action>
revocation: <revocation-condition-or-decision-ref>
decidedAt: <iso-8601>
```

Treat a project mismatch, operation outside `permittedOperations`, input/output ref drift, revocation, or missing recovery action as `BLOCKED`. A read permission never implies write permission.

## Planned Capability Table

| Requirement | Skill ref | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `gstack-design-consultation` | Establishing information architecture and key states | PM skeleton and `DESIGN.md` readable | [Journey/state workflow](references/journey-state-review.md) | 1 | `NEEDS_CONTEXT` |
| `required` | `open-pencil` | Producing OpenPencil exploration and the formal Candidate after Path selection | target surface/source refs readable; OpenPencil can inspect the target | Reject Agent Mode, record `WRONG_AGENT_ROUTE`, and resume with OpenPencil without consuming an attempt | 1 | `BLOCKED` |
| `required` | `gstack-plan-design-review` | Before Design Approval | candidate, preview, and local baseline readable | [Visual review](references/journey-state-review.md#review-the-produced-artifacts) | 1 | `BLOCKED` |
| `user-requested` | `stitch::generate-design` | Explicit request lists bounded Stitch generation | request/MCP/project/read scope and matching write authorization valid | Preserve OpenPencil exploration, prompt, and local UI contract | 2 | `BLOCKED` |
| `user-requested` | `stitch::extract-design-md` | Explicit request lists evidence extraction | request/source readable and operation authorized when it writes | Read canonical repository design truth | 1 | `BLOCKED` |
| `user-requested` | `stitch::manage-design-system` | Explicit request lists design-system mutation | request/project and operation authorization match | Record current ref and stop | 1 | `BLOCKED` |
| `user-requested` | `stitch::code-to-design` | Explicit request lists accepted implementation baseline lift | request/runnable page and matching upload authorization valid | Retain screenshot/HTML and pending state | 1 | `BLOCKED` |

## Artifact Authority

- A cross-repository `uiRef` identifies repository, repository-relative path and
  actual asset commit separately from the product reviewed commit. Verify the
  file exists at the asset commit before claiming Git-pinned acceptance.
- During migration, retain historical decisions and record old/new paths and
  content hashes. Copying assets proves transfer integrity, not historical
  approval. If reviewed-byte identity cannot be verified, preserve the original
  approval as historical evidence and keep implementation gated; do not invent
  an approved commit or rewrite old decision events.
- Treat repository `DESIGN.md`, approved Surface contracts, approved `.fig`, and Git-pinned `uiRef` as canonical design inputs.
- Mark manually requested adapter/export files under `.stitch/**` as `GENERATED / NOT CANONICAL`; record source paths, request ref, and scoped operations.
- Treat Stitch screens, HTML, screenshots, and metadata as exploration or Candidate evidence. They do not change Shared/Surface ownership, select a direction, approve a design, or authorize implementation.
- Rebuild generated Stitch inputs from canonical sources when drift occurs.

For settings pages, apply [设置页分组与间距](../../../../docs2/handbook/standards/frontend-standards.md#设置页分组与间距) in the screen/state trace: identify the owning group, initial state, save scope and neighboring layout. Explain any always-visible form on a multi-topic page.

## Stage Completion

Persist each focused Capability result before the next Capability. Compile the screen/state trace, interaction contract, key states, accessibility expectations, review findings, Human decisions, and accepted `uiRef`. Record `ui-acceptance` only after Design Approval. Check the management Issue current plan, required Comment, durable knowledge, and the existing design reference; preserve the approved `uiRef` and record the sync outcome in the Stage Result before recommending `rd-harness-contract`.

## Evaluation Invariants

- Map every PM acceptance criterion to observable screen/state evidence or a named non-visual Contract verification; preserve unresolved gaps.
- Review the actual exported frames against the journey, state deltas, and Surface sources before presenting directions. Record structural checks, semantic/visual review, and Human decisions separately in the existing Stage Result Evidence table.
- Allow Path A and Path B to complete with structured OpenPencil and without Stitch availability.
- Activate Stitch only after an explicit `stitch-exploration-request`; classify it as `user-requested`.
- Bind each Stitch write to the exact Initiative, Issue, `projectId`, operations, refs, recovery, and revocation fields.
- Reject Pen Agent Mode as `WRONG_AGENT_ROUTE` without consuming the structured OpenPencil attempt.
- Keep Human Direction Selection and Human Design Approval independent.
- Preserve generated Stitch evidence as non-canonical and keep the approved `uiRef` recoverable from Git.
- Behavior-bearing UI evidence includes the actual state owner, transport/generated-client path, server readback, lifecycle/reset, and test; a visual artifact alone cannot complete the Contract handoff.

## Main Flow source handoff

Keep the ordered entry/action/result/return paths, role handoffs, same-page state variants and configuration-to-display references available to [Main Flow](../main-flow/SKILL.md). Preserve original approved design refs. PM materialize combines these paths with Contract facts; an approved screenshot does not prove an API, server readback or recovery behavior.
