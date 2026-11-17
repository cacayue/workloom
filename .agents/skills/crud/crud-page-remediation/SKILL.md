---
name: crud-page-remediation
description: >-
  Implement or remediate one governed backoffice CRUD page from a validated
  frontend page contract. Use for new, standardized, or optimized list/tree CRUD
  pages after rd-harness-page-ui has explicitly produced a CRUD
  design_review_context in contract mode.
  Always consume the repository crud:preflight verdict, governor, and archetype
  selector; route governed and bounded short-task work through the current
  repository commands and verify profile-specific parity.
---

# CRUD Page Remediation

Consume the page contract explicitly produced by `rd-harness-page-ui` in
`contract` mode, then
execute the repository CRUD workflow for one page.

## Required inputs and reads

Require:

- one target page or target directory;
- one user goal;
- `design_review_context` with `page_family: CRUD`, `crud_archetype: LIST|TREE`,
  contract depth, target inputs, query transactions, action inventory, state and
  responsive assertions, open discrepancies, and evidence requirements;
- the current `crud:preflight` JSON verdict.

Read in order:

1. `docs2/handbook/guides/crud-template-adoption.md`;
2. `.agents/skills/rd-harness-auto/page-ui/SKILL.md`;
3. `.agents/skills/rd-harness-auto/page-ui/references/crud-list-profile.md`
   or `crud-tree-profile.md`;
4. `.agents/skills/crud/crud-dual-template-governor/SKILL.md`;
5. `.agents/skills/crud/crud-archetype-selector/SKILL.md`;
6. the target page, directly related files, tests, route, permissions, and data
   owners;
7. active AIDLC Initiative refs and Units when preflight selects the governed lane.

Read the common-stage workflow only when the user also requests delivery
preparation.

## Routing and ownership

Use this sequence:

```text
crud:preflight
  -> crud-dual-template-governor
  -> crud-archetype-selector
  -> rd-harness-page-ui CRUD profile contract
  -> CRUD executor/command
  -> profile parity and evidence
```

The page contract owns visible outcome, query behavior, actions, content,
states, responsive behavior, and acceptance. Preflight owns `governed`,
`short-task`, or `unknown`. The governor and selector own lane and archetype.
This skill owns one-page implementation orchestration and verification.

Run the repository command truth:

```bash
pnpm -C src/web run crud:preflight \
  --path <page-path> \
  --mode <new|standardize|optimize> \
  --goal "<goal>" \
  --json
```

Follow `recommendedCommand` for a governed verdict. Use `/crud-new` or
`/crud-standardize` for the matching governed/short-task operation. Use
`/page-optimize` only for a bounded existing-page optimization with
`lane=short-task`.

## Execution workflow

Apply [Frontend Execution](../../rd-harness-auto/references/frontend-execution.md) to implementation, including direct calls to this skill. One continuous native Worker dispatches the selected CRUD executor/command through Pi and owns its verification and recovery. Preserve the preflight lane, page contract, allowed paths and existing evidence records; Root and an independent Reviewer retain acceptance. Pass the referenced CRUD instructions to the external executor and resolve unavailable slash commands to their installed entrypoints before execution.

1. Confirm the page contract and preflight refer to the same target path, goal,
   page family, and archetype.
2. Confirm every implementation Contract ID has a production owner and no active
   blocker.
3. Inspect the selected list/tree anchor and shared workspace Interface.
4. Map implementation slices to the target page Adapter, shared Modules, tests,
   and evidence.
5. Run repository-required impact analysis before editing existing symbols.
6. Implement one coherent slice at a time and run its focused test immediately.
7. Re-run affected governance, type, unit, and visual checks from the actual diff.
8. Return changed Contract IDs and evidence to the page contract. Preserve
   runtime, visual, and human acceptance as separate verdicts.

Keep business fields, permissions, copy, and data binding in the page Adapter.
Keep hero, query, section, state, inline-action, overlay, and footer baselines in
the governed shared Modules. Extend an existing shared prop, slot, or variant
when the verified contract requires reusable behavior.

## Profile parity

For `LIST`, verify every applicable region:

- page shell and hero;
- query and committed snapshot;
- state feedback;
- table and row-action overflow;
- overlays and focus return;
- pagination summary and query persistence.

For `TREE`, verify every applicable region:

- page shell and hero;
- query, expansion, and selected-node state;
- state feedback;
- tree, selected-node context, and workbench;
- node actions, overlays, and selection recovery.

Use explicit Source of Truth evidence for an excluded profile region. Preserve
the tenant anchor for list pages and category anchor for tree/workbench pages.
Profile parity means the page consumes the shared Interface and satisfies its
own business contract; it does not require copying an anchor's page-local
wrappers.

## Verification and completion

Start from `git diff --name-only` and classify each result as `FOCUSED`,
`AFFECTED`, or `FULL`.

For page-local iteration, run the smallest target component/composable tests and
the directly affected frontend checks. Run these repository gates when the diff
or closure stage requires them:

```bash
pnpm -C src/web verify:crud-workspace-governance
pnpm -C src/web verify:data-testid
pnpm -C src/web check
pnpm -C src/web test:unit
```

Establish runtime and authentication through testing standards, then use
the Testing Standards-selected browser and `gstack-qa-only` for page acceptance. Record
`E2E_DEFERRED_BY_REPOSITORY_POLICY`; run `python tools/dev-cli/dev.py test run`
only with explicit authorization.

Completion requires:

1. repo-native checks selected from the actual diff are terminal and passing;
2. selected profile regions have closed parity verdicts;
3. every implemented Contract ID has source and test evidence;
4. runtime, authenticated visual, and human verdicts retain their distinct
   statuses in the page contract.

Report the preflight verdict, lane, archetype, scope, changed files, Contract ID
mapping, commands, artifacts, open risks, and current contract status.

## Optional delivery handoff

Use `common-stage-orchestrator` with `stage=prepare-delivery` only after an
explicit remediation verdict and an explicit user request for commit grouping or
PR drafting. Pass verification status, commands, artifacts, Git status, diff
stat, changed files, target path, active Initiative/Unit, and risks. Delivery remains
draft-only when verification is incomplete.

## Stop conditions

Stop with the first recovery action when:

- `design_review_context` is missing, unresolved, stale, or targets another page;
- preflight returns `unknown`, missing facts, or an invalid verdict;
- page contract and preflight disagree on `LIST` or `TREE`;
- governed artifacts required by the verdict are incomplete;
- a short-task expands into shared workspace Interface changes, multiple pages,
  permission/data contract expansion, or a full user-path obligation;
- an action, query, state, responsive assertion, or evidence owner remains
  blocked;
- selected verification fails or remains running.

Use the matching governed AIDLC path when preflight or scope requires it.
