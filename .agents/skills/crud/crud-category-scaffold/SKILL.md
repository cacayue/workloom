---
name: crud-category-scaffold
description: Execute a tree-archetype CRUD task after routing is complete. Use this when a governed AIDLC Unit or a bounded short-task has already been resolved to the `category` archetype and you need to deliver or standardize a thin tree/workbench page adapter built on `TreeCrudLayout`, `NodeWorkbench`, and the split `index + QueryPanel + Workbench + composables/tests` structure. This is a downstream executor, not a free-form CRUD intake skill.
---

# CRUD Category Scaffold

Deliver the tree-archetype executor path for CRUD work.

This skill assumes `crud-dual-template-governor` and `crud-archetype-selector` already handled intake and routing.

## Required Inputs

Do not start execution without all of these:

- lane: `governed` or `short-task`
- active Initiative name when available
- target AIDLC Unit ID and Test Change Set in governed mode, or a bounded objective in short-task mode
- target path under `src/web/apps/backoffice-admin/src/views/**`
- routing result confirming `category`
- tree anchor reference
- acceptance criteria or AC→Evidence framing from the active task, or a short-task objective that can be mapped to acceptance evidence

If any of these are missing, fail closed and report the gap instead of collecting arbitrary user fields.

## Required Reads

Read these before editing:

1. Canonical references:
   - `docs2/handbook/standards/crud/backoffice-crud-generation-workflow.md`
   - `docs2/handbook/standards/crud/backoffice-crud-archetypes.md`
   - `docs2/handbook/standards/crud/backoffice-crud-sustainability.md`
   - `docs2/handbook/guides/crud-template-adoption.md`
   - `.agents/skills/crud/references/commands/crud-new.md` or `.agents/skills/crud/references/commands/crud-standardize.md`
2. Active Initiative artifacts when lane is `governed`:
   - `.gos/rd/aidlc-docs/initiatives/<initiative-id>/initiative.json`
   - published `requirementsRef`, `workflowPlanRef`, `unitRefs`, `auditRef`, and `stateRef`
   - the target Unit, its Test Change Set, and the matching current development authorization
3. Tree anchor:
   - `src/web/apps/backoffice-admin/src/views/product/category/**`
4. The target page and directly related files when standardizing an existing page or executing short-task lane work

## Delivery Contract

The output must stay a thin page adapter on top of governed tree primitives.

Default structure:

```text
index.vue
components/
composables/
QueryPanel.vue
Workbench.vue
__tests__/
```

Default layout model:

- `TreeCrudLayout`
- `NodeWorkbench`
- split adapter structure such as `index + QueryPanel + Workbench + composables/tests`

The page must not keep a monolithic tree workspace entry as the desired end state, and it must not recreate page-local baseline shells for hero, query, section, footer, or inline actions.

## Execution Flow

1. Confirm the lane, scope, and target path.
2. Reconcile the target with the tree anchor and shared contract.
3. Implement only the task-scoped tree/workbench adapter work.
4. Keep permissions on ABP codes plus `hasAccessByCodes`.
5. Keep loading / empty / error on the governed shared path.
6. Add or update tests around the split adapter and node behavior.
7. Produce AC→Evidence mapping tied to the executed task or short-task objective.

## Required Gates

Run these after implementation:

- `pnpm -C src/web verify:crud-workspace-governance`
- `pnpm -C src/web verify:data-testid`
- `pnpm -C src/web check`
- `pnpm -C src/web test:unit`

Use `runtime status` / `service health`, the Testing Standards-selected browser and `gstack-qa-only` for page acceptance. Record `E2E_DEFERRED_BY_REPOSITORY_POLICY`; run `python tools/dev-cli/dev.py test run` only with explicit authorization.

## Fail-Closed Rules

Stop and report a blocker when:

- the routing result is not explicitly `category`
- the task or target path is ambiguous
- required reads were not available for the selected lane
- governed execution lacks the target Unit, its Test Change Set, or matching development authorization
- the only way forward is keeping or inventing a monolithic page-local workspace shell
- access codes, gates, or anchor parity cannot be established
- short-task mode would actually require multi-page rollout or shared-contract migration

## Non-Goals

- Do not act as the first-line intake skill.
- Do not switch to list/table behavior.
- Do not ask the user for arbitrary entity schema as the default flow.
- Do not copy anchor page-local wrappers as template truth.
- Do not require an active AIDLC Initiative as a universal hard gate for bounded page-scoped work.
