# Design Reconstruction Verification Matrix

Use the smallest evidence layer that can observe the asserted behavior. Higher
layers do not erase lower-layer failures, and lower layers do not imply a
higher-layer pass.

| Layer | Proves | Typical evidence |
| --- | --- | --- |
| `CONTRACT` | Inventory, decisions, ownership, and acceptance coverage | Contract validator output |
| `FOCUSED` | Pure mapping, component states, emitted events, and local rendering | Targeted unit/component tests |
| `AFFECTED` | Type, route, request, token, and direct-consumer compatibility | Affected package checks and governance scripts |
| `RUNTIME` | Target services and frontend process are current and reachable | Runtime status, health, image/process freshness |
| `AUTH_FLOW` | Target route is accessible with the intended AI-first account Profile, tenant, and permission | Profile resolution plus authenticated navigation evidence from the selected driver |
| `VISUAL` | Layout, styling, interaction, responsive behavior, overlays, and scoped exploratory quality | selected-driver contract evidence plus a `gstack-qa-only` report and screenshots |
| `MANUAL` | Human acceptance of intended fidelity and approved deviations | Named decision and evidence references |

Report the exact layer with every pass statement.

## Profile evidence

Use the selected profile as the parity contract:

| Profile | Primary visual and interaction evidence |
| --- | --- |
| `GENERAL` | Target-derived region order, primary workflow, feedback, overlays, accessibility, responsive behavior |
| `ANALYTICAL` | Query context, KPI/chart/matrix balance, equal-value reading path, exception/inspector behavior |
| `CRUD/LIST` | Hero, query, state feedback, table, row actions, overlays, pagination summary |
| `CRUD/TREE` | Hero, query, state feedback, tree, selected-node context, workbench, overlays |

`FULL` verifies the complete applicable profile. `DELTA` verifies every reopened
Contract ID at every required viewport and retains the established evidence for
unaffected IDs.

## Required states

For each major region, cover the states that can occur:

- `loading` — loading affordance and disabled behavior;
- `ready` — complete usable data;
- `empty` — successful query with no matching records;
- `partial` — some sources or panels are available;
- `stale` — data freshness exceeds the applicable threshold;
- `unknown` — the product cannot currently establish the fact;
- `error` — diagnosable non-sensitive failure;
- `permission` — authorization denial or hidden capability;
- `overflow` — long labels, large values, many options, and constrained width.

Use component tests for state selection and browser evidence for geometry,
overlay, focus, scrolling, and text overflow.

For a chart, icon, or stateful visual region, add a focused assertion for the
contracted render state. Assert the icon identifier and the observable mark
properties that the region specifies, such as bar count, series presence, cap,
or flat/gradient fill. Use the target-specific `mark_spec`; avoid global pixel
thresholds.

## Required viewports

Repository analytical workspace defaults:

| Viewport | Primary checks |
| --- | --- |
| `1440x900` | Full reading path, first-screen density, KPI grid, chart/matrix balance |
| `1280x800` | Filter wrapping, table headers, secondary-column width, popup placement |
| `1024x768` | Target-derived region order, retained key content, governed overflow, reachable actions |

Capture the full App Layout when the shell is in scope or inherited. Include
open dropdown/popover evidence when overlay behavior is a contract item.

## Evidence rules

Every evidence record includes:

- contract IDs covered;
- Git ref and worktree;
- route, tenant scope, and permission context;
- runtime identity or run ID;
- viewport and theme;
- data-state description;
- artifact path;
- verdict and reviewer.

Every compared region also includes its `region_id`, related discrepancy IDs,
target crop, candidate crop, computed styles, and rendered identity where
applicable. Link the crop to a fixed fixture or authorized runtime data context.

Every command record also includes a unique check ID, process state, terminal
exit code, and final artifact. `RUNNING` and returned session IDs remain pending
evidence until the terminal result is collected. Repeated layers are valid when
their check IDs are unique.

Within the existing `VISUAL` content check, apply the root [Visible
Content](../../../../../DESIGN.md#visible-content) rule and [semantic copy,
necessity, and repetition](visual-diagnosis.md#semantic-copy-necessity-and-repeated-descriptions)
to added or changed visible elements in the scoped regions before judging
ownership or repetition. Record findings in the existing discrepancy ledger;
follow the existing `apply`/`verify` handling, without a standalone gate.

Use the same fixed data context for baseline and candidate comparisons. A
screenshot from an older frontend process remains historical evidence. A 401 or
route guard proves authorization behavior only. A healthy process proves
availability only.

Use the repository runtime registry as the runtime identity authority. Record
ad-hoc development servers as diagnostic evidence. Require visible route/page
identity, tenant, permission, and target-page reachability before a capture
supports visual acceptance.

Visual comparison checks five categories in order:

1. shell and region structure;
2. visible-content necessity, then content and real-data semantics;
3. interaction and overlays;
4. token, typography, spacing, alignment, and iconography;
5. responsive and state behavior.

Record each discrepancy under one contract ID. This keeps remediation MECE and
prevents a general visual finding from being patched in several unrelated
components.

For disputed color, typography, and icon findings, attach computed styles and
the rendered component or glyph identity. Reopen the relevant discrepancy and
contract verdict when later user feedback contradicts a prior pass.

## Promotion sequence

| Status | Required evidence |
| --- | --- |
| `IMPLEMENTED` | Contract, focused, and affected checks pass; visual-expression decisions are implemented. |
| `ACCEPTANCE_READY` | Repository runtime, authenticated target page, required viewports, regional captures, scoped exploratory QA, and closed discrepancies pass. |
| `ACCEPTED` | `ACCEPTANCE_READY` evidence plus named human acceptance and any approved deviation. |
