---
name: architecture::safe-refactoring-executor
description: Plan and execute refactoring in small, reversible steps with tests after each change, explicit rollback points, and behavior-preserving checkpoints. Use this when users want to restructure risky code without big-bang edits, especially in legacy or highly coupled systems.
---

# Safe Refactoring Executor

## Purpose

Reduce refactoring risk by forcing changes into test-gated, reviewable slices instead of one dangerous rewrite.

## When to Use

- User wants to extract classes, split aggregates, move methods, or untangle legacy code
- The code is fragile, business-critical, or under-tested
- A refactor plan needs rollback points and evidence of preserved behavior

## Inputs

- Refactoring goal, target files, and existing test command
- Optional: constraints on branch strategy, commit cadence, or rollback method

## Outputs

- For Workloom, save the stepwise plan with checkpoints using the [development plan directory and format](../../../../docs/plans/README.md). Return the repository link to the executor.
- Test and verification points after each step
- Manual rollback strategy and stop conditions; the bundled scripts do not auto-revert code for you

## Workflow

1. Translate the goal into the smallest behavior-preserving steps.
2. Add or identify tests that guard each step.
3. Execute one step at a time, validating before proceeding.
4. Stop immediately on failing verification and revert to the last known good state.

## Guardrails

- Never batch multiple risky moves into one unverifiable step.
- Never continue after a red test without first restoring a working state.
- Prefer mechanical refactors before semantic redesign.
- Use the repo's existing verification and test commands as the gate for every step; if none exist, define the gate before proceeding.

## Bundled References

- Read `references/refactoring-safety-playbook.md` when you need step sizing heuristics, rollback triggers, or sequencing patterns for risky legacy code.

## Bundled Scripts

- Use `node scripts/parse-refactoring-goal.mts` to turn a natural-language refactoring goal into a structured micro-step plan.
- Use `node scripts/execute-step.mts` to run explicitly declared argv-style step commands with fail-closed safety checks; only approved entrypoints, approved targets, and repo-local helper artifacts (`--step-file`, `--output`) are accepted, and refusals are written as structured JSON when the output path itself is valid.
- Use `node scripts/run-tests.mts` to run argv-style verification commands from approved developer entrypoints only: readonly `git` checks with repo-local scope, repo-local `dotnet build/test/format`, approved package-manager scripts with repo-local directory overrides, legacy allowlisted Python script paths or approved Python modules plus repo-local path arguments, and repo-local helper artifacts (`--output-json`, `--output-log`).
- Use `node scripts/safe-refactor.mts` to orchestrate baseline tests, optional step execution, post-step verification, and a final Markdown report; it rejects repo-local path escapes for plan/state/report artifacts, and failed steps still require manual restoration to the last known good state.

## Follow-ups

- Pair with `unit-test-auto-generator` when coverage is missing.
- Pair with `architecture::implicit-concept-extractor` to decide what should be extracted.
