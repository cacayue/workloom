# Performance Regression Playbook

## Read this when

- You need to decide what counts as a meaningful regression.
- You are wiring benchmark comparisons into CI.
- You need to explain why a slowdown is a hard failure, a warning, or just noise.

## 1. Start with repeatable inputs

- Prefer benchmark harnesses that run multiple iterations and export structured artifacts.
- Use the same runtime, hardware tier, and benchmark configuration for baseline and candidate runs whenever possible.
- Treat one-off local timings as hints, not gates.

## 2. Compare the right metrics

- **Mean time / latency**: useful for direct slowdown checks.
- **Operations per second**: useful when the benchmark exports throughput directly.
- **Allocated bytes**: catches hidden memory regressions that may not show up as latency immediately.
- **Gen0 / Gen1 / Gen2 counts**: useful for extra context, usually not the only gate.

## 3. Threshold guidance

- Start with explicit thresholds rather than vague “looks slower.”
- A small threshold such as 3-5% may be appropriate for stable hot-path microbenchmarks.
- Allocation thresholds are often slightly looser because small absolute increases can look large in percentage terms.
- If the benchmark environment is noisy, surface warnings instead of hard failures until the harness is stabilized.

## 4. Reporting rules

- Show the raw baseline and candidate values next to the delta.
- Distinguish missing metrics from passing metrics.
- Keep unmatched benchmark names visible so accidental renames do not hide regressions.
- Include the exact thresholds used in the report header.

## 5. CI integration reminders

- Store normalized JSON as an artifact so future runs can compare against the same schema.
- Fail closed only on metrics the team agreed to gate.
- Publish the Markdown report even on success so drift history stays reviewable.
