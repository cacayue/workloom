---
name: performance-aware-coding-assistant
description: Review .NET code for allocation pressure, GC churn, contention, sync-over-async, large-object usage, and avoidable hot-path costs, then suggest measurable improvements. Use this whenever users ask why C# code is slow, memory-hungry, or contention-heavy, or when performance-sensitive code is being written, reviewed, or refactored.
---

# Performance-Aware Coding Assistant

## Purpose

Help engineers write and review .NET code with performance costs made explicit before they become production incidents.

This skill pushes the conversation from “maybe this is slow” to “here is the likely hot path, here is the highest-value fix, and here is how to measure it.”

## When to Use

- User is optimizing a hot path or reviewing critical code
- Memory growth, GC time, or CPU usage is becoming visible
- A PR introduces heavy loops, string processing, pooling, or async pipelines
- A request path mixes `await` with `.Result` or `.Wait()`
- Code is considering `Span<T>`, `Memory<T>`, pooling, batching, or concurrency trade-offs

## Do Not Use When

- The main question is which concurrency primitive or pipeline model to choose before coding; use `async-concurrency-pattern-recommender` instead.
- The evidence comes primarily from production traces, dumps, or incident artifacts; use `production-diagnostics-assistant` first.

## Inputs

- C# source files, benchmark output, traces, or a performance symptom description
- Optional: latency budget, throughput target, or memory constraints
- Optional: whether the code is request-path, background job, streaming pipeline, or batch processing

## Outputs

- Ranked hotspot list with likely causes
- Safer rewrite options with measurement suggestions
- Benchmark or profiling plan for validation
- Trade-off notes that explain when not to optimize yet

## Report Structure

Use this shape unless the user asks for a different format:

1. **Observed or suspected hotspot**
2. **Why it is expensive**
3. **Highest-value fixes first**
4. **Complexity / readability trade-offs**
5. **Measurement plan**
6. **Before/after validation checklist**

## Workflow

1. Classify the symptom: allocation/GC, blocking async, contention, serialization/reflection, data-structure overhead, or excessive fan-out.
2. Identify allocation-heavy, blocking, or contention-prone patterns.
3. Suggest targeted changes such as pooling, `Span<T>`, batching, reducing copies, or async cleanup.
4. Estimate the trade-off between complexity and likely gain.
5. Recommend how to verify the claim with BenchmarkDotNet, counters, or runtime diagnostics.

## Decision Heuristics

- If the code is on a hot path, avoid repeated allocations that can be pooled or sliced.
- If the code mixes async with blocking waits, fix correctness and throughput before micro-optimizing.
- If the object is a value concept, consider immutable `record` modeling when it simplifies copying and comparison without new churn.
- If buffers exceed large-object-heap thresholds, challenge repeated large allocations first.
- If improvement cannot be measured, treat the change as suspicious until proven.

## Guardrails

- Measure before and after; do not justify changes with guesswork alone.
- Avoid micro-optimizations that reduce clarity without meaningful impact.
- Preserve correctness, cancellation, and disposal semantics.
- Do not recommend `Span<T>` or pooling as a reflex where the path is not hot.
- Keep the first fix the safest high-leverage one, not the fanciest one.

## Bundled References

- Read `references/performance-review-playbook.md` when you need hotspot triage heuristics, measurement plans, or common .NET fix patterns.

## Bundled Scripts

- Use `scripts/generate-performance-review.py` to generate a deterministic performance review artifact with hotspot framing, candidate fixes, and a measurement checklist.
- Treat the script as a **review generator** once the symptom type is understood. It structures findings consistently; it does not replace profiling or hotspot discovery.

## Follow-ups

- Pair with `performance-regression-detector` to keep gains from regressing.
- Pair with `production-diagnostics-assistant` when symptoms come from live systems.
