---
name: crud-tenant-scaffold
description: Execute a list-archetype CRUD task after routing is complete. Use this when a governed AIDLC Unit or a bounded short-task has already been resolved to the `tenant` archetype and you need to deliver or standardize a thin page adapter built on `ListCrudLayout` and shared workspace primitives. This is a downstream executor, not a free-form CRUD intake skill.
---

# CRUD Tenant Scaffold

Deliver the list-archetype executor path for CRUD work.

This skill assumes `crud-dual-template-governor` and `crud-archetype-selector` already did the intake and routing work.

## Required Inputs

Do not start execution without all of these:

- lane: `governed` or `short-task`
- active Initiative name when available
- target AIDLC Unit ID and Test Change Set in governed mode, or a bounded objective in short-task mode
- target path under `src/web/apps/backoffice-admin/src/views/**`
- routing result confirming `tenant`
- list anchor reference
- acceptance criteria or AC→Evidence framing from the active task, or a short-task objective that can be mapped to acceptance evidence

If any of these are missing, fail closed and report the gap instead of asking for free-form entity fields.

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
3. List anchor:
   - `src/web/apps/backoffice-admin/src/views/saas/tenant/**`
4. The target page and directly related files when standardizing an existing page or executing short-task lane work

## Delivery Contract

The output must stay a thin page adapter on top of shared list primitives.

Default structure:

```text
index.vue
components/
composables/
datas/
__tests__/
```

Default layout model:

- `ListCrudLayout`
- shared workspace primitives and seams
- page-owned business fields, permissions, copy, and data flow only

The page must not reclaim baseline ownership of hero, query shell, section shell, footer shell, or inline-action shell.

## Execution Flow

1. Confirm the lane, scope, and target path.
2. Reconcile the target with the list anchor and shared contract.
3. Implement only the task-scoped list adapter work.
4. Keep permissions on ABP codes plus `hasAccessByCodes`.
5. Keep loading / empty / error on the governed shared path.
6. Add or update tests required by the touched adapter slices.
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

- the routing result is not explicitly `tenant`
- the task or target path is ambiguous
- required reads were not available for the selected lane
- governed execution lacks the target Unit, its Test Change Set, or matching development authorization
- the only way forward is inventing page-local baseline wrappers
- access codes, gates, or anchor parity cannot be established
- short-task mode would actually require multi-page rollout or shared-contract migration

## Non-Goals

- Do not act as the first-line intake skill.
- Do not switch to tree/workbench behavior.
- Do not ask the user for arbitrary entity schema as the default flow.
- Do not copy anchor page-local wrappers as template truth.
- Do not require an active AIDLC Initiative as a universal hard gate for bounded page-scoped work.
