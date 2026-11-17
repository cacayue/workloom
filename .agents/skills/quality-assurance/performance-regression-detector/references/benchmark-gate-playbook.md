# Benchmark Gate Playbook

## Read this when

- You need to formalize how benchmark results become a gate instead of an anecdote.

## Baseline strategy

- Store a known-good benchmark artifact per hot path.
- Keep benchmark inputs, runtime, and machine assumptions explicit.
- Version threshold decisions with the code they protect.

## Threshold guidance

- Use tighter thresholds for allocations than for noisy wall-clock results.
- Separate “warn” from “fail” for low-confidence regressions.
- Escalate when multiple metrics degrade together.

## CI wording

- State metric, threshold, baseline source, and next action.
- Include rerun guidance when noise is suspected.
