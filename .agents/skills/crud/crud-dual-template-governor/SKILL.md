---
name: crud-dual-template-governor
description: Primary skill entry for backoffice CRUD generation and standardization under the dual-template model. Use this whenever a task needs to create or standardize a CRUD page, especially when the request mentions AIDLC Units, `/crud-new`, `/crud-standardize`, `/page-optimize`, list/tree routing, anchor parity, or verification gates. Prefer governed mode when an active AIDLC Initiative exists; otherwise start a short-task lane that can execute immediately while still enforcing archetype routing, anchor parity, gates, and AC→Evidence output.
---

# CRUD Dual Template Governor

Own the CRUD intake path.

This skill is the wrapper entry for the dual-template operating model:

`governor -> selector -> rd-harness-page-ui CRUD profile -> crud-page-remediation -> tenant/category executor`

It supports two execution lanes:

- `governed` lane: an active AIDLC Initiative/Unit exists and remains the primary truth source
- `short-task` lane: no active AIDLC Initiative exists, but the request is page-scoped and can start immediately without waiting for a full change artifact set

## Required Inputs

Gather or confirm only the minimum routing facts:

- target path
- whether the request is new generation or standardization
- optional goal / short-task objective
- the repo-native preflight verdict when one exists

Run the repo-native preflight before you do any lane reasoning:

```bash
pnpm -C src/web run crud:preflight --path <page-path> --mode <new|standardize|optimize> --goal "<goal>" --json
```

Treat that JSON as the single routing truth. Do not rebuild lane heuristics from scratch inside this skill.

If the verdict returns `lane=unknown`, stop and ask only for the listed `missingFacts`. Do not continue with free-form CRUD discovery.

## Required Reads

Read these before routing:

1. Canonical workflow references:
   - `docs2/handbook/standards/crud/backoffice-crud-generation-workflow.md`
   - `docs2/handbook/standards/crud/backoffice-crud-archetypes.md`
   - `docs2/handbook/standards/crud/backoffice-crud-sustainability.md`
   - `docs2/handbook/guides/crud-template-adoption.md`
   - `.agents/skills/rd-harness-auto/page-ui/SKILL.md`
   - `.agents/skills/crud/crud-page-remediation/SKILL.md`
2. Command-entry references:
   - `.agents/skills/crud/references/commands/crud-new.md`
   - `.agents/skills/crud/references/commands/crud-standardize.md`
   - `.agents/skills/crud/references/commands/page-optimize.md`
3. Anchor references:
   - list anchor: `src/web/apps/backoffice-admin/src/views/saas/tenant/**`
   - tree anchor: `src/web/apps/backoffice-admin/src/views/product/category/**`
4. Active Initiative artifacts when a governed lane exists:
   - `.gos/rd/aidlc-docs/manifest.json`
   - `.gos/rd/aidlc-docs/initiatives/<initiative-id>/initiative.json`
   - the published stable refs and target Unit
5. The target page and directly related files when no active Initiative exists and the task is page-scoped short work

## Fail-Closed Checklist

Do not dispatch any executor until all applicable checks are satisfied:

- the execution lane is explicit: `governed` or `short-task`
- if a related active AIDLC Initiative exists, stay in the governed lane
- in governed mode, stable refs, the target Unit and its Test Change Set are locatable
- before governed implementation dispatch, the current development authorization matches the Unit revision and approved scope
- in short-task mode, the work is bounded to one page and directly related files
- the target task or short-task objective can be mapped to acceptance criteria
- required command-entry and handbook references are present
- anchor parity reference can be identified
- mandatory verification gates are known
- proof surfaces are treated as reference-only, not template truth
- AC→Evidence structure can be emitted
- the task does not silently expand into shared-contract rollout without being called out

If any item fails, stop and report the missing truth source.

## Routing Flow

1. Run the repo-native preflight and capture the JSON verdict.
2. If the verdict returns `lane=governed`, load the active Initiative artifacts referenced by the verdict.
3. If the verdict returns `lane=short-task`, load the target page plus anchors as the primary evidence set.
4. If the verdict returns `lane=unknown`, stop with the verdict's `missingFacts`.
5. Run the fail-closed checklist.
6. Invoke `crud-archetype-selector` to resolve `tenant` or `category`.
7. Use `rd-harness-page-ui` to create and validate the matching
   `CRUD/LIST` or `CRUD/TREE` page contract and `design_review_context`.
8. Emit the execution brief.
9. Dispatch through `crud-page-remediation` to the matching executor:
   - `crud-tenant-scaffold`
   - `crud-category-scaffold`
10. Ensure the executor reports Contract ID → evidence, AC→Evidence, and
    required gates.

## Design Review Gate

Use `plan-design-review` only as a review-only checkpoint when:

- stable AIDLC refs exist, or the short-task lane still has unresolved IA / state / accessibility ambiguity
- IA, state coverage, responsive behavior, accessibility, shell parity, or third-archetype drift still look incomplete

Do not treat `plan-design-review` as a template generator or a replacement for this governor.

## Output Contract

Before execution, emit a brief like this:

```md
**Mode**: new | standardize
**Lane**: governed | short-task
**Active Change**: <name> | none
**Task**: <task id or label> | short-task objective
**Target Path**: <path>

**Required Reads**
- ...

**Archetype Decision**
- `tenant` | `category`
- evidence: ...
- anchor: ...

**Required Gates**
- `pnpm -C src/web verify:crud-workspace-governance`
- `pnpm -C src/web verify:data-testid`
- `pnpm -C src/web check`
- `pnpm -C src/web test:unit`
- use the Testing Standards-selected browser and `gstack-qa-only` for page acceptance; record `E2E_DEFERRED_BY_REPOSITORY_POLICY`; `python tools/dev-cli/dev.py test run` requires explicit authorization

**AC→Evidence Frame**
- AC 1 -> ...
- AC 2 -> ...

**Dispatch**
- `rd-harness-page-ui` with `CRUD/LIST` or `CRUD/TREE`
- `crud-page-remediation` after contract validation
```

## Boundaries

- Do not generate the page directly inside this skill.
- Do not ask broad field-collection questions as the default workflow.
- Do not promote proof surfaces or design-review output into template truth.
- Do not skip task updates and verification evidence once execution is complete.
- Do not require active AIDLC Initiative as a universal hard gate when the work is clearly a bounded short task.
- Do not let short-task mode become a loophole for multi-page rollout or shared-contract migration.
- Do not reimplement lane selection inside the skill once `crud:preflight` exists.
