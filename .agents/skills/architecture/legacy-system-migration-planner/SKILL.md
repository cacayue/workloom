---
name: architecture::legacy-system-migration-planner
description: Use when a team needs to decompose a legacy .NET monolith into bounded contexts, Strangler Fig phases, and ACL-backed extraction plans without a big-bang rewrite.
---

# Legacy System Migration Planner

## Purpose

Translate legacy-system facts into a reversible migration roadmap that makes bounded contexts, seams, and risk visible.

## When to Use

- The system is a legacy .NET Framework or monolithic .NET application with shared state or tangled integrations.
- The team needs candidate service boundaries, extraction order, or a coexistence strategy.
- The question is about incremental modernization, not a greenfield architecture decision.

## Do Not Use When

- You only need a first-pass domain map or language cleanup without a roadmap; use `architecture::ddd-context-mapper` instead.
- You are already deep inside a single aggregate or value-object decision; use `architecture::aggregate-design-assistant` or `architecture::value-object-entity-converter` instead.
- You are doing deployment, rollout, or runtime tuning after the migration plan exists; use `deployment-patterns` or `production-diagnostics-assistant` instead.

## Inputs

- JSON facts about the system, domains, pain points, dependencies, constraints, and known blast-radius limits.
- Optional: repository paths, ADRs, metrics, incident notes, team boundaries, and target release constraints.
- If you want a deterministic artifact, pass structured facts that include `system_name` (or legacy `system`), `assumptions`, `contexts`, `constraints`, and `validation`.

## Outputs

- Candidate bounded contexts with confidence and extraction rationale.
- A Strangler Fig roadmap with reversible phases, validation gates, and rollback notes.
- Anticorruption-layer responsibilities, coexistence seams, and open questions that still need answers.

## Workflow

1. Normalize the facts and make assumptions explicit before suggesting a path.
2. Identify bounded contexts and seams using business capability boundaries, not just technical layers.
3. Rank extraction candidates by learning value, coupling, and blast radius.
4. Draft reversible phases with coexistence, ACL translation, validation, and rollback.
5. Use the bundled script when you want a repeatable Markdown roadmap from structured JSON facts.

## Guardrails

- Do not recommend a big-bang rewrite unless the evidence shows the scope is genuinely smaller than the migration cost.
- Keep the new model clean; translate through ACLs instead of leaking legacy terminology or data quirks.
- Prefer seams at APIs, facades, queues, or integration edges over database-first slicing.
- Call out missing tests, observability, or data-migration strategy as blockers, not footnotes.
- Treat reversibility as a requirement: every phase should have a rollback and validation path.

## Bundled References

- `references/migration-playbook.md` — heuristics for bounded-context discovery, Strangler sequencing, ACL design, and reversible phase planning.

## Bundled Scripts

- `scripts/generate_migration_roadmap.py` — reads structured JSON facts and writes a deterministic phased roadmap Markdown document.

## Bundled Assets

- `assets/templates/migration-roadmap.template.md` — Markdown scaffold used by the script.
- `assets/examples/migration-facts.example.json` — sample input facts for local practice or eval setup.

## Evals

- `evals/evals.json` — prompts, expected output, and verifiable expectations for roadmap quality.
- Use the expectations to check for bounded contexts, reversible phases, explicit assumptions, and ACL guidance.

## Follow-ups

- Pair with `architecture::ddd-context-mapper` to sharpen the context split.
- Pair with `production-diagnostics-assistant` to prioritize high-pain seams.
- Pair with `database-migrations` when the roadmap includes schema changes or data backfill work.
