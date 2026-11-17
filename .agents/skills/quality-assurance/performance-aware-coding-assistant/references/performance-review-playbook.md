# Performance Review Playbook

## Read this when

- You need a sharper hotspot triage checklist before suggesting code changes.
- You want to separate real bottlenecks from cargo-cult optimization.

## First-pass hotspot scan

- Allocation-heavy loops and repeated string building
- Sync-over-async or blocking waits in request flows
- Lock contention, global caches, or coarse-grained critical sections
- Repeated serialization, reflection, or avoidable LINQ on hot paths
- Large object heap pressure from repeated large arrays or strings
- Fan-out and over-parallelism that inflate tail latency instead of helping throughput

## Golden principles distilled from the source guidance

- Do not guess: benchmark or profile first.
- GC is not the enemy; avoidable allocation pressure is.
- Async should stay async all the way through the call chain.
- Use `Span<T>`, `Memory<T>`, `ArrayPool<T>`, or `ObjectPool` when repeated copying/allocation is actually the cost center.
- Prefer the simplest fix that meaningfully moves latency, throughput, or memory.

## Measurement plan

- Prefer BenchmarkDotNet for isolated code paths.
- Prefer counters/traces when the symptom is only visible in realistic runtime conditions.
- Compare before/after with the same workload and environment assumptions.
- Use PerfView or equivalent runtime tooling when GC or allocation patterns are unclear.
- Check p95/p99 latency, not just averages, for request-path code.

## Common fixes

- Pool buffers and builders where lifetime is short and repeated.
- Replace accidental blocking with end-to-end `await`.
- Batch I/O and reduce fan-out where tail latency dominates.
- Pre-size collections when cardinality is predictable.
- Replace repeated substring/copy work with slicing where safe.
- Narrow lock scope or change coordination strategy when contention dominates.

## Review prompts

- What exact workload makes this path hot?
- Is the cost CPU, allocation, blocking, or coordination?
- What is the cheapest experiment that can confirm the suspicion?
- If the optimization adds complexity, what measurable gain justifies it?
