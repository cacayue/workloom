---
name: test-list-card-repair
description: Repair and upgrade `docs2/testing/cards/*/*.md` Agent Task Cards against current code, runtime truth, real API evidence, and completed card evidence such as `02-category-management.md`. Use this whenever a test-list card is too thin, mixes mock-only Playwright specs into real acceptance claims, lacks validation commands, button coverage, coverage artifacts, evidence paths, or when the user asks to补测试说明/测试清单/Task Card for a feature, service, tool, or journey in `docs2/testing/cards`.
---

# Test List Card Repair

## Overview

Use this skill to turn a thin or stale `docs2/testing/cards/*/*.md` card into a current, evidence-oriented `Agent Task Card`.

The goal is not to restate handbook rules. The goal is to reconstruct the card from live repository truth:

- current page / service code
- current API adapters and route usage
- current E2E or unit tests
- current runtime and evidence conventions

If a card cannot be proven from code or tests, write `Unknown/TODO`. Do not invent completion.

## Read First

Before editing a card, read these sources in order:

1. `docs2/testing/cards/AGENTS.md`
2. `docs2/handbook/standards/testing-standards.md`
3. `docs2/testing/ai-first/index.md`
4. the target card itself
5. one nearby stronger card for pattern reference
   - feature cards: start from the current setup cards; archived `01-goods-management.md` and `02-category-management.md` supply historical examples
   - service cards: read the closest service card and the matching real API / real runtime spec

Then read only the code and tests needed for the target card. Prefer current page files, current API files, and the exact E2E or unit tests that exercise the same surface.

When a neighboring card already has a completed verification writeback, use it as an acceptance-quality example. Extract the reusable pattern, not the run-specific verdict. the archived `02-category-management.md` is a historical pattern reference for:

- separating mock-only specs from real API acceptance
- tracking Host / Tenant mode differences
- requiring every visible button to resolve to `通过`, `失败`, `禁用符合预期`, `当前模式下不显示且符合预期`, or `Unknown/TODO`
- writing coverage artifacts such as `*.acceptance-coverage.json`
- recording final `Validation commands`, `Button coverage`, `Mainline coverage`, `Common issue coverage`, `Test results`, `Evidence`, `Remaining issues`, and `Risks`

## Workflow

### 1. Classify the card

Decide which card type you are repairing:

- `feature card`: page-level acceptance for one feature page
- `service card`: one backend/runtime dependency that supports a feature flow
- `tool card`: orchestration or operator entrypoint
- `journey card`: cross-feature chain

This choice controls what the card must emphasize.

### 2. Build the truth matrix

Extract a compact evidence matrix before writing:

- current route or page entry
- current runtime/auth assumption
- real API endpoints actually used
- visible buttons, dialogs, drawers, guards, and table actions
- existing real tests
- existing mock-only tests
- recommended validation commands
- evidence artifact paths

For feature cards, include page-level `data-testid` and runtime-visible button coverage.

For service cards, include upstream consumer, endpoint contract, success path, failure path, and runtime probe commands.

For completed or nearly completed feature cards, also capture the evidence writeback contract:

- `runId`, gate verdict, critical spec, and whether the command was the standard entry or a fallback
- coverage artifact path, preferably a machine-readable JSON file under `test-reports/web/runs/{runId}/gate/`
- per-section status summaries for validation, button coverage, mainline coverage, common issue coverage, and residual risks
- explicit distinction between historical failure records and current blocking failures

### 3. Separate real evidence from mock-only evidence

This is the highest-value repair step.

When a Playwright spec uses `page.route()` or hand-built fixture payloads, treat it as a UI contract or mock contract unless the file clearly proves real network access.

Use wording like:

- `当前 spec 仍以 page.route() mock 为主，只能作为页面契约回归，不构成真实 API 验收完成证据`
- `当前 real api lane 已由 <file> 提供，可作为服务级或 API 级真值`

Never let a mock-only spec stand in for runtime acceptance.

### 4. Rewrite the card with fail-closed structure

Every repaired card must keep the `Agent Task Card` shape and include at least:

1. `测试情况`
2. `Goal`
3. `Scope`
4. `API Contract`
5. `Done Definition`
6. `Non-goals`
7. `Required Steps`
8. `Output Format`

Write from current repository truth, not from prior documentation wording.

### 5. Add the right sections for the card type

Feature cards usually need these additions:

- current button coverage range
- button-to-API or button-to-UI mapping
- recommended validation commands
- evidence path format
- `Validation commands`
- `Button coverage`
- `Mainline coverage`
- `Common issue coverage`

Service cards usually need these additions:

- runtime dependency chain
- endpoint coverage matrix
- success/failure coverage
- auth or storage-state dependency
- evidence path format

Tool cards usually need these additions:

- which artifact is truth and which file is only a pointer
- operator command entry
- success/failure artifacts
- writeback or completion semantics

Journey cards usually need these additions:

- ordered cross-card checkpoints
- handoff dependencies
- feature/service/tool boundaries

## Repair Rules

### Feature cards

Write the card so it answers:

- what is the smallest real user goal?
- which visible buttons must be classified?
- which buttons hit real API and which are UI-only?
- which failure paths must be proven?
- which existing specs are mock-only and therefore insufficient?

Do not stop at list query plus one happy-path write. If the current page visibly exposes more actions, record them.

Use the category-management card as the expected level of detail for rich feature pages:

- List query controls, creation controls, row or workbench actions, tree/table interactions, guard hints, disabled states, and mode-specific visibility.
- Map each write action to a concrete endpoint, or prove that the action is blocked by UI guard or server rejection in that mode.
- Treat mode differences as first-class acceptance rules. For example, a Tenant-only guard can be a passing result when the product contract forbids a write that Host mode may perform.
- Require real readback after mutations. A clicked button or successful toast is not enough if the card claims API acceptance.
- Preserve `page.route()` specs as useful UI contract regressions, but keep them out of the final acceptance verdict unless a real API lane also exists.

Recommended feature-card coverage sections:

- `Validation commands`: command, standard/fallback classification, `runId`, result summary, and supplemental unit tests when page composables or guards changed
- `Button coverage`: button, mode, location, precondition, expected API/UI behavior, actual result, conclusion, evidence path
- `Mainline coverage`: real load, create/readback, each mutation/readback, mode-specific guard or success behavior
- `Common issue coverage`: runtime/auth prerequisites, required fields, protected rows, guard behavior, pure UI operations, filter reset, write failure feedback, and mock-only boundary

### Service cards

Write the card so it answers:

- which feature depends on this service?
- which endpoint or runtime contract is the actual dependency?
- how is auth obtained?
- what is the success proof?
- what is the failure proof?
- which existing real spec already covers part of this contract?
- what gap still remains?

### Tool cards

Write the card so it answers:

- what is the single operator outcome?
- which command is the true entrypoint?
- which artifact is acceptance truth?
- which artifact is only a pointer or cache?
- what writeback is required after success or failure?

## Failure records

Record new failures in the original Issue/Plan/Stage Result and link the card ref back. Historical error-list records are read-only under docs2/archive/testing/error-list. Preserve unresolved status and ownership gaps.

## Guardrails

- Do not copy `testing-standards.md` into the card.
- Do not claim a card is complete if only mock evidence exists.
- Do not invent endpoints, permissions, buttons, or evidence paths.
- Do not widen the scope into unrelated modules.
- If the repository already has a stronger neighboring card, mirror its level of specificity, not its exact wording.
- If a failure path or evidence location is unclear, mark `Unknown/TODO`.

## Working Style

- Prefer `rg` to locate tests, endpoints, and `data-testid`.
- Read the smallest set of files that proves the card.
- Patch the card directly instead of writing a separate plan.
- Keep the card actionable for the next agent: commands, expected artifacts, and blocking conditions must all be executable.

## Reference

When you need a quick checklist or section pattern, read:

- `references/card-patterns.md`
