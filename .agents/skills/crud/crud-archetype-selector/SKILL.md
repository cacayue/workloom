---
name: crud-archetype-selector
description: Resolve the CRUD archetype (`tenant` list flow or `category` tree flow) from active AIDLC Initiative artifacts when available, or from bounded short-task evidence plus anchor pages when no active Initiative exists. Use this whenever a backoffice CRUD task needs list/tree routing, even if the user phrases it as "create a CRUD page", "standardize this page", "page optimize", or "which template should I use". Interactive questioning is the fallback, not the default.
---

# CRUD Archetype Selector

Route CRUD work to the correct dual-template executor.

This skill is a router inside the CRUD stack:

`crud-dual-template-governor -> crud-archetype-selector -> rd-harness-page-ui CRUD profile -> crud-page-remediation`

It is not the primary intake entry. If the request is still at "I need a CRUD page", the correct first entry is `crud-dual-template-governor` or the matching `/crud-new` / `/crud-standardize` command.

If a `/page-optimize` preflight already found a related active AIDLC Initiative, do not continue with bounded-remediation heuristics. Stay in the governed lane with that Initiative.

Lane selection comes from the repo-native preflight command:

```bash
pnpm -C src/web run crud:preflight --path <page-path> --mode <new|standardize|optimize> --goal "<goal>" --json
```

This skill consumes that verdict. It does not decide `governed` vs `short-task` by itself.

## Required Reads

Read these sources before making any archetype decision:

1. Canonical workflow references:
   - `docs2/handbook/standards/crud/backoffice-crud-generation-workflow.md`
   - `docs2/handbook/standards/crud/backoffice-crud-archetypes.md`
   - `docs2/handbook/standards/crud/backoffice-crud-sustainability.md`
   - `docs2/handbook/guides/crud-template-adoption.md`
   - `.agents/skills/rd-harness-auto/page-ui/SKILL.md`
2. Anchor references:
   - list anchor: `src/web/apps/backoffice-admin/src/views/saas/tenant/**`
   - tree anchor: `src/web/apps/backoffice-admin/src/views/product/category/**`
3. Active Initiative artifacts when they exist:
   - `.gos/rd/aidlc-docs/manifest.json`
   - `.gos/rd/aidlc-docs/initiatives/<initiative-id>/initiative.json`
   - the published `requirementsRef`, `workflowPlanRef`, `unitRefs`, `auditRef`, and `stateRef`
4. The target page and directly related files when routing a short-task lane without active AIDLC Initiative

If these reads are missing, do not guess.

## Decision Order

### 1. Start from the best available truth source

Prioritize Unit wording, Requirements, Workflow Plan, and acceptance refs over user paraphrase when an active Initiative exists. When no active Initiative exists, prioritize the target page, its directly related files, and anchor parity over ad hoc restatement.

### 2. Match the behavior shape

Route to `tenant` when the evidence points to a list/table workflow:

- flat records with no required parent-child navigation
- pagination, filters, bulk actions, or row actions as primary interaction
- modal or drawer create/edit flows
- parity with `saas/tenant` and `ListCrudLayout`

Route to `category` when the evidence points to a tree/workbench workflow:

- parent-child or recursive structure
- selected-node context or node-scoped actions
- rename, reparent, reorder, tree navigation, or node summary flows
- parity with `product/category`, `TreeCrudLayout`, and `NodeWorkbench`

### 3. Emit the routing brief

Return the archetype together with:

- evidence summary
- required anchor reference
- required reads for the downstream executor
- mandatory verification gates
- blocker details when the evidence is insufficient

## Fail-Closed Rules

Stop and return an explicit blocker when any of these are true:

- bounded remediation preflight already found a related active AIDLC Initiative, but the caller did not provide that Initiative context
- the caller did not provide the repo-native preflight verdict and is trying to infer the lane ad hoc
- in governed mode, stable refs or the target Unit are missing
- in short-task mode, the target page or directly related files cannot be identified
- list/tree anchor reference is missing for the chosen route
- the task is still ambiguous after reading artifacts
- the only evidence comes from proof surfaces or ad hoc user guesses

Only ask the user a clarifying question after the required reads are done and the evidence still cannot distinguish list from tree. Ask for the missing evidence, not for a full free-form restatement.

## Output Contract

Always return a structured routing brief in this shape:

```md
**Archetype**: tenant | category | ambiguous
**Lane**: governed | short-task

**Evidence**
- Task / artifact evidence: ...
- Anchor parity: ...
- Why this is not the other archetype: ...

**Required Reads**
- ...

**Required Gates**
- `pnpm -C src/web verify:crud-workspace-governance`
- `pnpm -C src/web verify:data-testid`
- `pnpm -C src/web check`
- `pnpm -C src/web test:unit`
- use the Testing Standards-selected browser and `gstack-qa-only` for page acceptance; record `E2E_DEFERRED_BY_REPOSITORY_POLICY`; `python tools/dev-cli/dev.py test run` requires explicit authorization

**Next Step**
- Build the matching `rd-harness-page-ui` CRUD profile contract
- Hand validated `design_review_context` to `crud-page-remediation`
  or
- Stop with blocker: ...
```

## Boundaries

- Do not generate files.
- Do not collect arbitrary entity fields as the default workflow.
- Do not promote proof surfaces into template truth.
- Do not replace `plan-design-review`; that tool stays review-only and runs after the stable AIDLC refs exist.
