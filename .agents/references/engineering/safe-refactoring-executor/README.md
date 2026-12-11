---
name: architecture::safe-refactoring-executor
description: 高风险重构按可回退的小步推进，默认复用既有检查和 4A 观测，缺覆盖就报告。apps/desktop 禁用自动化写测（ADR 0012）；仅核心包或治理脚本获明确写测授权后，经 workloom-test 4B 改测试。
---

# Safe Refactoring Executor

> **Workloom 写测边界（ADR 0012）**：`apps/desktop` 禁用自动化测试套件，固定走 4A 观测；核心包与治理脚本默认只复用既有检查并报告覆盖缺口，未获当前任务合同或用户本轮明确写测授权前，严禁新增、修改或删除任何测试文件（获授权后统一经 [workloom-test](../../../skills/workloom/workloom-test/SKILL.md) 4B 进入）。

## Purpose

Reduce refactoring risk by forcing changes into small, verifiable slices instead of one dangerous rewrite.

## When to Use

- User wants to extract classes, split aggregates, move methods, or untangle legacy code
- The code is fragile, business-critical, or under-tested
- A refactor plan needs rollback points and evidence of preserved behavior

## Inputs

- Refactoring goal, target files, and available verification commands or observations
- Optional: constraints on branch strategy, commit cadence, or rollback method

## Outputs

- For Workloom, save the stepwise plan with checkpoints using the [development plan directory and format](../../../../docs/plans/README.md). Return the repository link to the executor.
- Test and verification points after each step
- Manual rollback strategy and stop conditions; the bundled scripts do not auto-revert code for you

## Workflow

1. Confirm test-writing boundaries first: default to existing checks and 4A observations (ADR 0012; `apps/desktop` forbids automated test suites), report uncovered gaps, and never add, change, or delete tests without explicit authorization for a core package or governance script through [workloom-test](../../../skills/workloom/workloom-test/SKILL.md) (4B).
2. Translate the goal into the smallest behavior-preserving steps and map each step to its existing check or 4A observation gate.
3. Execute one step at a time, validating before proceeding.
4. Stop immediately on failing verification and revert to the last known good state.

## Guardrails

- Never batch multiple risky moves into one unverifiable step.
- Never continue after a red test without first restoring a working state.
- Prefer mechanical refactors before semantic redesign.
- Use the repo's existing verification and observation commands as the gate for every step; if coverage is missing and test edits are not explicitly authorized, report the gap instead of adding tests.

## Bundled References

- Read `references/refactoring-safety-playbook.md` when you need step sizing heuristics, rollback triggers, or sequencing patterns for risky legacy code.

## Bundled Scripts

- Use `node scripts/parse-refactoring-goal.mts` to turn a natural-language refactoring goal into a structured micro-step plan.
- Use `node scripts/execute-step.mts` to run explicitly declared argv-style step commands with fail-closed safety checks; only approved entrypoints, approved targets, and repo-local helper artifacts (`--step-file`, `--output`) are accepted, and refusals are written as structured JSON when the output path itself is valid.
- Use `node scripts/run-tests.mts` to run argv-style verification commands from approved developer entrypoints only: readonly `git` checks with repo-local scope, repo-local `dotnet build/test/format`, approved package-manager scripts with repo-local directory overrides, legacy allowlisted Python script paths or approved Python modules plus repo-local path arguments, and repo-local helper artifacts (`--output-json`, `--output-log`).
- Use `node scripts/safe-refactor.mts` to orchestrate baseline tests, optional step execution, post-step verification, and a final Markdown report; it rejects repo-local path escapes for plan/state/report artifacts, and failed steps still require manual restoration to the last known good state.

## Follow-ups

- Pair with `architecture::implicit-concept-extractor` to decide what should be extracted.
