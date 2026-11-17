---
name: capacity-planning-load-test-generator
description: Use when a team needs evidence-based capacity planning, mixed-workload load-test scenarios, and k6 starter artifacts before a traffic spike or production change.
---

# Capacity Planning Load Test Generator

## Purpose

Turn traffic and topology facts into a capacity report and starter load bundle that exposes assumptions and bottlenecks.

## When to Use

- The system is about to face a launch, campaign, seasonal spike, or other traffic surge.
- The team needs a realistic mixed-workload load model rather than a synthetic single-endpoint test.
- Capacity planning needs to be grounded in architecture facts, metrics, or explicit assumptions.
- The output should include a runnable starter bundle for k6 and a Markdown report for review.

## Do Not Use When

- You are only debugging a single endpoint or one query; use `performance-aware-coding-assistant` or `production-diagnostics-assistant` instead.
- You are comparing code versions or microbenchmarks; use `performance-regression-detector` instead.
- You need deployment steps rather than load modeling; use `deployment-patterns` instead.

## Inputs

- JSON facts about workloads, endpoints, background jobs, SLOs, dependencies, staging limits, and safety boundaries.
- Optional: expected concurrency, headroom targets, latency budgets, and current instance counts.
- If you want a deterministic artifact, pass structured facts that include `workloads`, `stages`, `capacity_targets`, and `validation`.

## Outputs

- Mixed workload model with request mix, stage plan, and explicit headroom assumptions.
- Bottleneck-first findings across app, database, cache, and third-party dependencies.
- A Markdown capacity report plus a starter k6 bundle for safe staging validation.

## Workflow

1. Normalize the facts and make every assumption explicit.
2. Model traffic by user journey and workload mix, not just by endpoint count.
3. Identify bottlenecks first so the plan explains what will fail before it claims what will scale.
4. Build a scenario ladder that covers warm-up, steady state, spikes, soak, and recovery.
5. Render the report and k6 bundle with the bundled script when the facts are already structured.

## Guardrails

- Make every assumption explicit when logs or metrics are incomplete.
- Prefer staging or controlled pre-production validation over direct production stress.
- Distinguish capacity estimation from guaranteed production behavior; a load test only proves what it measured.
- Never target production write paths, third-party APIs, or billable external dependencies without explicit authorization and safety controls.
- Stop when a safety threshold is crossed or the test would leave the staging environment in an unsafe state.

## Bundled References

- `references/load-planning-playbook.md` — heuristics for mixed workloads, bottleneck-first thinking, and safe staging validation.

## Bundled Scripts

- `scripts/generate_capacity_bundle.py` — reads structured JSON facts and writes a Markdown capacity report plus a starter k6 bundle.

## Bundled Assets

- `assets/templates/capacity-report.template.md` — Markdown scaffold used by the report generator.
- `assets/templates/k6-script.template.js` — starter k6 script template used to build the bundle.
- `assets/templates/k6-readme.template.md` — notes and safety instructions for the generated bundle.
- `assets/examples/capacity-facts.example.json` — sample capacity facts for local practice or eval setup.

## Evals

- `evals/evals.json` — prompts, expected output, and verifiable expectations for load-model quality.
- Use the expectations to check for mixed workloads, explicit assumptions, safe staging validation, and bottleneck-first analysis.

## Follow-ups

- Pair with `performance-regression-detector` for microbenchmark gates.
- Pair with `production-diagnostics-assistant` if a load test exposes failures.
- Pair with `database-migrations` when the bottleneck is schema or index pressure.
