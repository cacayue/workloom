#!/usr/bin/env python3
"""Generate a deterministic concurrency recommendation and optional C# skeleton."""

from __future__ import annotations

import argparse
from pathlib import Path


WORKLOAD_CHOICES = [
    "request-response",
    "fan-out",
    "queue",
    "pipeline",
    "reactive-stream",
    "shared-state",
    "background-worker",
]

ORDERING_CHOICES = ["none", "global", "per-key"]
BACKPRESSURE_CHOICES = ["none", "bounded", "required"]
RATE_LIMIT_CHOICES = ["none", "global", "per-dependency"]
STATE_CHOICES = ["stateless", "partitioned", "shared-mutable"]
FAILURE_CHOICES = ["fail-fast", "retry-idempotent", "resume-individual"]


def recommend_pattern(
    args: argparse.Namespace,
) -> tuple[str, list[str], list[str], list[str]]:
    reasons: list[str] = []
    risks: list[str] = []
    metrics: list[str] = []

    if args.workload_type == "request-response":
        pattern = "async/await end-to-end"
        reasons.append(
            "Request/response flows usually need non-blocking I/O before they need extra concurrency primitives."
        )
        reasons.append(
            "Using `async`/`await` through the full call chain preserves cancellation and avoids `.Result`/`.Wait()` deadlock risks."
        )
        metrics.extend(["request latency", "thread pool queue length", "timeout rate"])
    elif args.workload_type == "fan-out":
        if args.backpressure in {"bounded", "required"} or args.rate_limit != "none":
            pattern = "Task.WhenAll + SemaphoreSlim"
            reasons.append(
                "The workload is a finite fan-out, so task aggregation stays simple."
            )
            reasons.append(
                "Bounding concurrency prevents burst traffic from turning into unbounded downstream pressure."
            )
            if args.rate_limit != "none":
                reasons.append(
                    "A semaphore gives an explicit place to respect rate limits instead of hoping the downstream absorbs the burst."
                )
        else:
            pattern = "Task.WhenAll"
            reasons.append(
                "The workload is an independent finite fan-out with no strong need for queue semantics."
            )
            reasons.append(
                "`Task.WhenAll` keeps the implementation lightweight when each call can run independently."
            )
        metrics.extend(["in-flight task count", "downstream latency", "retry count"])
    elif args.workload_type in {"queue", "background-worker"}:
        pattern = "Channel<T>"
        reasons.append(
            "Producer/consumer workloads map naturally to an in-memory queue with explicit readers and writers."
        )
        reasons.append(
            "`Channel<T>` makes backpressure visible and keeps ingestion separate from processing."
        )
        metrics.extend(["queue depth", "oldest item age", "consumer lag"])
    elif args.workload_type == "pipeline":
        pattern = "TPL Dataflow"
        reasons.append(
            "A multi-stage pipeline benefits from stage-by-stage parallelism, buffering, and completion propagation."
        )
        reasons.append(
            "TPL Dataflow is a better fit than ad hoc tasks when each stage has its own throughput and failure behavior."
        )
        metrics.extend(
            ["block input count", "block completion/fault count", "stage latency"]
        )
    elif args.workload_type == "reactive-stream":
        pattern = "Rx"
        reasons.append(
            "The problem is modeled as a push-driven stream, so composition and subscription semantics matter."
        )
        reasons.append(
            "Rx is appropriate when transformation over time is part of the domain, not just an implementation detail."
        )
        metrics.extend(["subscription count", "event lag", "dropped event count"])
    else:
        if args.state_model == "partitioned" or args.ordering == "per-key":
            pattern = "Partitioned work with Channel<T> or keyed SemaphoreSlim"
            reasons.append(
                "The real constraint is key-based ordering, so partitioning is safer than forcing a single global lock."
            )
            reasons.append(
                "A keyed lane preserves per-key order while still allowing concurrency across independent keys."
            )
            metrics.extend(
                ["partition queue depth", "per-key lag", "lock wait duration"]
            )
        else:
            pattern = "lock / SemaphoreSlim / ConcurrentDictionary"
            reasons.append(
                "The workload centers on protecting shared mutable state rather than streaming or queue semantics."
            )
            reasons.append(
                "Narrow synchronization is safer than hiding shared state behind many competing tasks."
            )
            metrics.extend(
                ["lock contention", "critical section duration", "timeout count"]
            )

    if args.ordering == "global":
        risks.append(
            "Global ordering reduces concurrency sharply; confirm that total ordering is a real business requirement."
        )
    elif args.ordering == "per-key":
        reasons.append(
            "Per-key ordering suggests partitioned concurrency, not a single serialized pipeline."
        )

    if args.failure_mode == "retry-idempotent":
        reasons.append(
            "The design must make idempotency explicit before retries are scaled out."
        )
        risks.append(
            "Retries without idempotency can duplicate side effects under burst load."
        )
    elif args.failure_mode == "resume-individual":
        reasons.append(
            "Individual item failure isolation matters more than fail-fast completion semantics."
        )
    else:
        risks.append(
            "Fail-fast behavior is simpler, but a single bad item may stop an entire batch or stage."
        )

    if args.state_model == "shared-mutable":
        risks.append(
            "Shared mutable state is a correctness hotspot; challenge whether the state can be partitioned or narrowed."
        )
    if args.backpressure == "none":
        risks.append(
            "No explicit backpressure means bursts can shift the problem to memory growth or downstream saturation."
        )

    return pattern, reasons, risks, metrics


def build_markdown(args: argparse.Namespace) -> str:
    pattern, reasons, risks, metrics = recommend_pattern(args)
    notes = args.note or ["TODO: Add environment-specific constraints."]

    lines = [
        f"# Concurrency Recommendation: {args.scenario_name}",
        "",
        "## Workload Summary",
        f"- **Workload type**: {args.workload_type}",
        f"- **Ordering**: {args.ordering}",
        f"- **Backpressure**: {args.backpressure}",
        f"- **Rate limit**: {args.rate_limit}",
        f"- **State model**: {args.state_model}",
        f"- **Failure mode**: {args.failure_mode}",
        "",
        "## Primary Recommendation",
        f"- **Pattern**: {pattern}",
        "",
        "## Why This Fits",
    ]
    lines.extend(f"- {reason}" for reason in reasons)
    lines.extend(["", "## Operational Risks"])
    lines.extend(f"- {risk}" for risk in risks)
    lines.extend(["", "## Validation Checklist"])
    lines.extend(
        [
            "- Verify there are no blocking waits such as `.Result` or `.Wait()` in the hot path.",
            "- Verify cancellation flows through all async boundaries.",
            "- Verify concurrency is bounded explicitly rather than by accident.",
            "- Verify logs and metrics make lag, queue depth, retries, or contention observable.",
        ]
    )
    lines.extend(["", "## Metrics to Watch"])
    lines.extend(f"- {metric}" for metric in metrics)
    lines.extend(["", "## Notes"])
    lines.extend(f"- {note}" for note in notes)
    lines.append("")
    return "\n".join(lines)


def build_csharp(args: argparse.Namespace) -> str:
    pattern, _, _, _ = recommend_pattern(args)
    namespace = args.namespace

    if pattern == "async/await end-to-end":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System.Threading;",
                "using System.Threading.Tasks;",
                "",
                "public sealed class RequestHandler",
                "{",
                "    private readonly IRemoteDependency _remoteDependency;",
                "",
                "    public RequestHandler(IRemoteDependency remoteDependency)",
                "    {",
                "        _remoteDependency = remoteDependency;",
                "    }",
                "",
                "    public async Task<ResponseDto> HandleAsync(RequestDto request, CancellationToken cancellationToken)",
                "    {",
                "        var dependencyResult = await _remoteDependency.CallAsync(request.Id, cancellationToken).ConfigureAwait(false);",
                "        return new ResponseDto(dependencyResult);",
                "    }",
                "}",
                "",
                "public interface IRemoteDependency",
                "{",
                "    Task<string> CallAsync(string requestId, CancellationToken cancellationToken);",
                "}",
                "",
                "public sealed record RequestDto(string Id);",
                "",
                "public sealed record ResponseDto(string Value);",
                "",
            ]
        )

    if pattern == "Task.WhenAll":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "using System.Collections.Generic;",
                "using System.Linq;",
                "using System.Threading;",
                "using System.Threading.Tasks;",
                "",
                "public static class ConcurrencySample",
                "{",
                "    public static Task ProcessAsync(IEnumerable<Func<CancellationToken, Task>> operations, CancellationToken cancellationToken)",
                "    {",
                "        return Task.WhenAll(operations.Select(operation => operation(cancellationToken)));",
                "    }",
                "}",
                "",
            ]
        )

    if pattern == "Task.WhenAll + SemaphoreSlim":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "using System.Collections.Generic;",
                "using System.Linq;",
                "using System.Threading;",
                "using System.Threading.Tasks;",
                "",
                "public sealed class BoundedFanOutProcessor",
                "{",
                "    private readonly SemaphoreSlim _gate;",
                "",
                "    public BoundedFanOutProcessor(int maxConcurrency)",
                "    {",
                "        _gate = new SemaphoreSlim(maxConcurrency, maxConcurrency);",
                "    }",
                "",
                "    public Task ProcessAsync(IEnumerable<Func<CancellationToken, Task>> operations, CancellationToken cancellationToken)",
                "    {",
                "        return Task.WhenAll(operations.Select(operation => RunBoundedAsync(operation, cancellationToken)));",
                "    }",
                "",
                "    private async Task RunBoundedAsync(Func<CancellationToken, Task> operation, CancellationToken cancellationToken)",
                "    {",
                "        await _gate.WaitAsync(cancellationToken).ConfigureAwait(false);",
                "        try",
                "        {",
                "            await operation(cancellationToken).ConfigureAwait(false);",
                "        }",
                "        finally",
                "        {",
                "            _gate.Release();",
                "        }",
                "    }",
                "}",
                "",
            ]
        )

    if pattern == "Channel<T>":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "using System.Threading;",
                "using System.Threading.Channels;",
                "using System.Threading.Tasks;",
                "",
                "public sealed class QueueWorker<T>",
                "{",
                "    private readonly Channel<T> _channel = Channel.CreateBounded<T>(new BoundedChannelOptions(256)",
                "    {",
                "        SingleReader = false,",
                "        SingleWriter = false,",
                "    });",
                "",
                "    public ValueTask EnqueueAsync(T item, CancellationToken cancellationToken)",
                "    {",
                "        return _channel.Writer.WriteAsync(item, cancellationToken);",
                "    }",
                "",
                "    public async Task RunAsync(Func<T, CancellationToken, Task> handler, CancellationToken cancellationToken)",
                "    {",
                "        await foreach (var item in _channel.Reader.ReadAllAsync(cancellationToken).ConfigureAwait(false))",
                "        {",
                "            await handler(item, cancellationToken).ConfigureAwait(false);",
                "        }",
                "    }",
                "}",
                "",
            ]
        )

    if pattern == "TPL Dataflow":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System.Threading.Tasks;",
                "using System.Threading.Tasks.Dataflow;",
                "",
                "public static class PipelineSample",
                "{",
                "    public static ITargetBlock<string> Build()",
                "    {",
                "        var normalize = new TransformBlock<string, string>(input => Task.FromResult(input.Trim()));",
                "        var persist = new ActionBlock<string>(value => Task.CompletedTask, new ExecutionDataflowBlockOptions",
                "        {",
                "            MaxDegreeOfParallelism = 4,",
                "            BoundedCapacity = 128,",
                "        });",
                "",
                "        normalize.LinkTo(persist, new DataflowLinkOptions { PropagateCompletion = true });",
                "        return normalize;",
                "    }",
                "}",
                "",
            ]
        )

    if pattern == "Rx":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "using System.Reactive.Linq;",
                "",
                "public static class ReactiveSample",
                "{",
                "    public static IObservable<string> Build(IObservable<string> source)",
                "    {",
                "        return source",
                "            .Where(value => !string.IsNullOrWhiteSpace(value))",
                "            .Select(value => value.Trim())",
                "            .Throttle(TimeSpan.FromMilliseconds(100));",
                "    }",
                "}",
                "",
            ]
        )

    if pattern == "Partitioned work with Channel<T> or keyed SemaphoreSlim":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "using System.Collections.Concurrent;",
                "using System.Threading;",
                "using System.Threading.Tasks;",
                "",
                "public sealed class KeyedConcurrencyGate<TKey> where TKey : notnull",
                "{",
                "    private readonly ConcurrentDictionary<TKey, SemaphoreSlim> _gates = new();",
                "",
                "    public async Task RunAsync(TKey key, Func<CancellationToken, Task> operation, CancellationToken cancellationToken)",
                "    {",
                "        var gate = _gates.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));",
                "        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);",
                "        try",
                "        {",
                "            await operation(cancellationToken).ConfigureAwait(false);",
                "        }",
                "        finally",
                "        {",
                "            gate.Release();",
                "        }",
                "    }",
                "}",
                "",
            ]
        )

    return "\n".join(
        [
            f"namespace {namespace};",
            "",
            "using System.Collections.Concurrent;",
            "using System.Threading;",
            "",
            "public sealed class SharedStateCoordinator",
            "{",
            "    private readonly ConcurrentDictionary<string, object> _state = new();",
            "    private readonly SemaphoreSlim _gate = new(1, 1);",
            "",
            "    public SemaphoreSlim Gate => _gate;",
            "}",
            "",
        ]
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a deterministic concurrency recommendation and optional C# starter."
    )
    parser.add_argument(
        "--scenario-name", required=True, help="Scenario being reviewed."
    )
    parser.add_argument(
        "--workload-type",
        required=True,
        choices=WORKLOAD_CHOICES,
        help="Normalized workload category.",
    )
    parser.add_argument(
        "--ordering",
        default="none",
        choices=ORDERING_CHOICES,
        help="Ordering requirement.",
    )
    parser.add_argument(
        "--backpressure",
        default="bounded",
        choices=BACKPRESSURE_CHOICES,
        help="Backpressure expectation.",
    )
    parser.add_argument(
        "--rate-limit",
        default="none",
        choices=RATE_LIMIT_CHOICES,
        help="Rate-limit situation.",
    )
    parser.add_argument(
        "--state-model",
        default="stateless",
        choices=STATE_CHOICES,
        help="State-sharing model.",
    )
    parser.add_argument(
        "--failure-mode",
        default="retry-idempotent",
        choices=FAILURE_CHOICES,
        help="Failure handling expectation.",
    )
    parser.add_argument("--note", action="append", help="Environment-specific note.")
    parser.add_argument(
        "--namespace",
        default="ConcurrencySamples",
        help="Namespace for the optional C# output.",
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    parser.add_argument(
        "--csharp-output", help="Optional path for the generated C# starter skeleton."
    )
    args = parser.parse_args()

    markdown_output = Path(args.output)
    markdown_output.parent.mkdir(parents=True, exist_ok=True)
    markdown_output.write_text(build_markdown(args), encoding="utf-8")

    if args.csharp_output:
        csharp_output = Path(args.csharp_output)
        csharp_output.parent.mkdir(parents=True, exist_ok=True)
        csharp_output.write_text(build_csharp(args), encoding="utf-8")


if __name__ == "__main__":
    main()
