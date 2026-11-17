---
name: async-concurrency-pattern-recommender
description: Recommend the right .NET async or concurrency pattern—`async/await`, `Task.WhenAll`, `Channel`, TPL Dataflow, Rx, locks, or queues—based on workload shape, ordering, backpressure, cancellation, retries, and failure requirements. Use this whenever users mention deadlocks, `.Result`/`.Wait()`, webhook bursts, background workers, queue consumers, fan-out API calls, pipelines, rate limits, tenant ordering, backpressure, or need help choosing between .NET concurrency options safely.
---

# Async Concurrency Pattern Recommender

## Purpose

Choose concurrency primitives based on workload semantics instead of habit or incidental framework familiarity.

This skill turns the “async is the foundation of concurrency” principle into a practical design review. It helps teams go async end-to-end, prefer the simplest primitive that preserves correctness, and make backpressure, cancellation, idempotency, and observability explicit before adding parallelism.

## When to Use

- User needs to parallelize work but worries about correctness
- There is confusion around pipelines, queues, fan-out, throttling, or backpressure
- Existing async code shows blocking calls, deadlocks, or unbounded concurrency
- A team is debating `Task.WhenAll` vs `Channel<T>` vs TPL Dataflow vs Rx in .NET
- A workflow needs per-tenant ordering, bounded concurrency, retries, or queue depth control

## Do Not Use When

- The main issue is code-level allocation, GC pressure, or CPU hotspots in an already chosen design; use `performance-aware-coding-assistant` instead.
- The investigation starts from production dumps, counters, or postmortem evidence; use `production-diagnostics-assistant` first.

## Core Ideas to Preserve

- Go async end-to-end. Blocking on `.Result` or `.Wait()` usually turns a throughput problem into a correctness problem.
- Choose the primitive by workload shape: finite fan-out, bounded queue, multi-stage pipeline, push stream, or shared mutable state.
- Prefer the simplest primitive that preserves ordering, failure isolation, and backpressure.
- Retries require idempotency and cancellation discipline; more concurrency does not erase these concerns.
- Partition by key before reaching for global locks when the real requirement is ordered work per tenant, customer, or aggregate.

## Inputs

- Workload description, throughput goals, ordering constraints, and cancellation rules
- Optional: current code sample or failure symptom
- Optional: rate limits, retry policy, tenant/partition key, and observability expectations

## Outputs

- Recommended pattern with rationale
- Minimal implementation skeleton
- Risk notes for cancellation, retries, backpressure, and observability
- Validation checklist for bounded concurrency, ordering, and operational safety

## Report Structure

Use this shape unless the user asks for something else:

1. **Workload shape**
2. **Primary concurrency recommendation**
3. **Why this pattern fits better than the nearby alternatives**
4. **Ordering / backpressure / rate-limit implications**
5. **Failure, retry, and cancellation notes**
6. **Operational metrics to watch**
7. **Minimal C# starter shape**
8. **Open risks / assumptions**

## Workflow

1. Classify the workload: request/response, batch fan-out, stream, queue, or long-running worker.
2. Match the workload to the simplest viable primitive or framework.
3. Describe failure modes and operational implications.
4. Provide a small reference implementation path and validation checklist.

## Decision Heuristics

- Independent finite fan-out usually starts with `Task.WhenAll`; add `SemaphoreSlim` when concurrency must be bounded.
- Producer/consumer workloads that need explicit backpressure usually fit `Channel<T>`.
- Multi-stage pipelines with different parallelism and buffering needs often fit TPL Dataflow.
- Push-driven event composition or subscriptions may justify Rx, but only when the reactive model is truly part of the problem.
- Shared mutable state is a design smell first; if it must exist, prefer narrowing it with partitioning, `ConcurrentDictionary`, `lock`, or `SemaphoreSlim` instead of hiding it behind unbounded tasks.
- If the requirement is “preserve order per tenant but scale across tenants,” think partitioned concurrency before global ordering.

## Guardrails

- Do not introduce parallelism without an idempotency and cancellation story.
- Prefer simpler primitives before heavier frameworks.
- Call out where ordering, affinity, or shared state makes concurrency unsafe.
- Do not recommend unbounded task creation for bursty inputs.
- Do not treat retries as safe unless the side effects are idempotent or compensatable.

## Bundled References

- Read `references/concurrency-decision-playbook.md` when you need a workload-to-pattern decision table, failure-mode checklist, or validation guidance.

## Bundled Scripts

- Use `scripts/generate-concurrency-recommendation.py` to turn a normalized workload description into a deterministic Markdown recommendation and optional C# starter skeleton.
- Treat the script as a **decision formatter and scaffold generator** after the workload shape, ordering model, and backpressure needs are known. It does not replace code reading or architectural judgment.

## Follow-ups

- Pair with `performance-aware-coding-assistant` when throughput is also a concern.
- Pair with `production-diagnostics-assistant` for live async failures or starvation.
