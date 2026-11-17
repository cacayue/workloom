# Card Repair Patterns

## Thin card symptoms

Treat a card as under-specified when it shows one or more of these patterns:

- only lists a broad Goal and generic Scope
- says "真实 API" but cites only `page.route()`-driven specs
- has no validation commands
- has no evidence path format
- omits visible page buttons or row actions
- omits failure paths
- omits auth/runtime prerequisites
- mixes feature concerns and service concerns without separating them

## Feature card checklist

Repair feature cards with this minimum matrix:

- page route
- auth mode
- visible button range
- button to API/UI mapping
- success path
- failure path
- mock-only boundary
- recommended validation commands
- evidence path format
- output sections for validation, button coverage, mainline coverage, and common issue coverage

Historical feature-card examples (current methods live under docs2/testing/cards):

- `docs2/plans/archive/2026-08-10-test-card-canonical-acceptance-graph/refs/01-goods-management.md`
- `docs2/plans/archive/2026-08-10-test-card-canonical-acceptance-graph/refs/02-category-management.md`

Use `02-category-management.md` as the strongest local example when repairing a page with many visible actions. It demonstrates that a feature card can be marked passed only after the card records:

- a standard runtime or gate command with `runId`
- a real API critical spec, separate from any mock-only page contract spec
- a machine-readable coverage artifact such as `product-category-management.acceptance-coverage.json`
- button coverage with resolved / unknown / failed counts
- mainline coverage with mutation plus readback, not just click success
- common issue coverage for runtime prerequisites, guard states, form validation, pure UI actions, and write-failure feedback
- remaining issues separated into current blockers vs historical records

## Service card checklist

Repair service cards with this minimum matrix:

- owning service
- upstream consumer page or flow
- exact endpoint(s)
- auth dependency
- runtime/service-health probe
- one success proof
- one failure proof
- current real spec
- current gap, if any
- evidence path format

## Real vs mock rule of thumb

Use this distinction consistently:

- `request.get/post/put` against runtime endpoint with real auth state: service/API truth
- page flow with live runtime endpoint and no `page.route()` interception: real page truth
- `page.route()` interception or fully synthetic payloads: mock/UI contract truth only

When both mock and real specs exist, name the boundary in the card. For example, write that the mock spec is a UI contract regression and the real spec or gate run is the acceptance truth. Do not let a previous mock-only success overwrite a newer real failure.

## Mode and guard coverage

For feature pages with role, tenant, scope, or ownership differences, make mode behavior part of the matrix instead of a footnote:

- Record the mode or identity used for each button or action, such as Host, Tenant, Shared, or Unknown/TODO.
- Mark guarded actions as passing only when the guard is the expected product behavior for that mode and the evidence proves no unintended write succeeded.
- Require readback for allowed writes and guard/error evidence for forbidden writes.
- Include visible guard hints, disabled buttons, hidden buttons, and server rejection paths when they are part of the user-facing contract.

## Evidence writeback pattern

When a card has been executed, append or refresh structured result sections rather than replacing the task definition with a vague pass statement. The writeback should make the next agent able to rerun or audit the result:

- `Validation commands`: exact commands, standard/fallback label, `runId`, verdict, and supplemental unit/integration commands
- `Button coverage`: status summary, counts, important mode-specific conclusions, and paths to screenshots or JSON artifacts
- `Mainline coverage`: real load, create, mutations, readback, and guard-specific outcomes
- `Common issue coverage`: expected failures and negative paths
- `Test results`: latest verdict, critical spec, and flake signal if known
- `Evidence`: gate result, coverage artifact, artifact index, screenshots, and readback JSON paths
- `Remaining issues`: current blockers first; historical error-list references only if they are non-blocking or still relevant
- `Risks`: runtime or infrastructure risk that can affect future reruns

## Output section hints

Feature cards often benefit from:

- `Validation commands`
- `Button coverage`
- `Mainline coverage`
- `Common issue coverage`

Service cards often benefit from:

- `Validation commands`
- `Runtime dependencies`
- `Route or endpoint coverage`
- `Success/failure coverage`

## Fail-closed language

Prefer explicit wording such as:

- `若当前证据仅来自 mock-only spec，不得回填为通过`
- `无法确认时写 Unknown/TODO，不得默认判定通过`
- `未生成 runId、gate verdict 或页面工件时，不得宣称 acceptance 完成`
