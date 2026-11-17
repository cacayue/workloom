---
name: performance-regression-detector
description: Detect BenchmarkDotNet-style performance regressions by normalizing baseline and candidate benchmark outputs, comparing thresholds, and producing a CI-friendly regression report. Use this when users ask for perf gates, benchmark comparisons, regression alerts after refactors, or help deciding whether a change slowed down hot paths or increased allocations.
---

# Performance Regression Detector

## Purpose

Turn raw benchmark artifacts into a repeatable pass/fail regression check so teams can catch latency or allocation drift before shipping.

## When to Use

- A refactor or optimization needs a measurable performance gate.
- The team has baseline and candidate benchmark artifacts and wants a structured comparison.
- CI should fail on statistically meaningful slowdowns, throughput drops, or allocation growth.
- Users want a human-readable regression report instead of eyeballing benchmark tables.

## Do Not Use When

- No benchmark artifacts or repeatable benchmark command exists yet.
- The question is broad load or capacity planning rather than microbenchmark regression; use `capacity-planning-load-test-generator` instead.
- The measurements come from unstable, noisy ad-hoc timing rather than a controlled benchmark harness.

## Inputs

- Baseline benchmark artifact and candidate benchmark artifact.
- Optional: explicit thresholds for mean-time regression, allocation growth, or throughput drop.
- Optional: metadata such as commit SHA, branch, scenario name, or benchmark label.

## Outputs

- Normalized benchmark JSON with a consistent internal schema.
- Regression comparison JSON with pass/fail status, warnings, and per-benchmark deltas.
- Markdown report suitable for CI artifacts, PR comments, or manual review.

## Workflow

1. Normalize raw benchmark outputs into a stable metric schema.
2. Match benchmarks by name and compare baseline versus candidate deltas.
3. Flag regressions based on explicit thresholds and note missing or unmatched benchmarks.
4. Produce a Markdown report that distinguishes hard failures from informational drift.

## Guardrails

- Make threshold assumptions explicit; do not imply a universal regression threshold.
- Warn when metrics are missing, renamed, or too sparse for a reliable comparison.
- Keep unmatched benchmarks visible so silent renames do not hide regressions.
- Prefer repeatable benchmark artifacts over single-run stopwatch timings.

## Bundled References

- Read `references/performance-regression-playbook.md` when you need threshold guidance, CI integration tips, or interpretation rules for mean time, throughput, and allocations.

## Bundled Scripts

- Use `scripts/normalize-benchmark-results.py` to ingest JSON, CSV/TSV, or Markdown benchmark artifacts and convert them into a common JSON schema.
- Use `scripts/compare-benchmark-results.py` to compare normalized baseline and candidate results against configurable regression thresholds.
- Use `scripts/generate-regression-report.py` to render comparison JSON into a CI-friendly Markdown report.

## Follow-ups

- Pair with `capacity-planning-load-test-generator` when the next question is system-level capacity rather than microbenchmark drift.
- Pair with `production-diagnostics-assistant` when a benchmark regression also shows up in runtime traces or production telemetry.
