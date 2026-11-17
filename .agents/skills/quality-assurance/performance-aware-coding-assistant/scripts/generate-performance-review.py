#!/usr/bin/env python3
"""Generate a deterministic performance review artifact from a symptom type."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import TypedDict


class SymptomDefinition(TypedDict):
    cause: str
    fixes: list[str]
    measure: list[str]


SYMPTOM_MAP: dict[str, SymptomDefinition] = {
    "allocation-gc": {
        "cause": "Repeated allocations or copies increase GC pressure on a hot path.",
        "fixes": [
            "Reduce temporary allocations and repeated copies.",
            "Consider pooling short-lived buffers or builders.",
            "Pre-size collections when cardinality is predictable.",
        ],
        "measure": [
            "BenchmarkDotNet micro-benchmark for the isolated code path.",
            "Runtime allocation counters under a representative workload.",
        ],
    },
    "sync-over-async": {
        "cause": "Blocking waits inside async flows reduce throughput and can starve threads.",
        "fixes": [
            "Replace `.Result` / `.Wait()` with end-to-end `await`.",
            "Preserve cancellation and disposal semantics during cleanup.",
            "Flatten layered wrappers that reintroduce blocking.",
        ],
        "measure": [
            "Compare thread-pool utilization before and after the fix.",
            "Load-test the request path and observe latency percentiles.",
        ],
    },
    "contention": {
        "cause": "A coarse-grained lock or shared mutable state is forcing serialized work under burst load.",
        "fixes": [
            "Narrow lock scope or reduce the guarded work.",
            "Replace one global critical section with more targeted coordination.",
            "Re-check whether batching or immutable snapshots lower contention safely.",
        ],
        "measure": [
            "Profile CPU and contention counters under burst traffic.",
            "Compare p95/p99 latency before and after the change.",
        ],
    },
    "loh": {
        "cause": "Repeated large allocations likely push data onto the large object heap and increase pause time.",
        "fixes": [
            "Reduce repeated large array or string allocation.",
            "Use pooling where ownership and lifetime are clear.",
            "Stream or chunk output instead of buffering whole payloads.",
        ],
        "measure": [
            "Capture allocation traces or PerfView data.",
            "Compare GC pause time and memory peaks under the same export workload.",
        ],
    },
    "fanout": {
        "cause": "Over-parallelism or excessive downstream fan-out can inflate coordination cost and tail latency.",
        "fixes": [
            "Limit concurrency deliberately instead of maximizing it blindly.",
            "Batch downstream calls where it reduces overhead.",
            "Measure whether fewer concurrent branches actually improve tail latency.",
        ],
        "measure": [
            "Load-test with different concurrency caps.",
            "Compare p95/p99 latency and downstream error rates.",
        ],
    },
}


def build_markdown(args: argparse.Namespace) -> str:
    symptom = SYMPTOM_MAP[args.symptom_type]
    candidate_fixes = args.fix or symptom["fixes"]
    measurement_plan = args.measure or symptom["measure"]
    tradeoffs = args.tradeoff or [
        "Keep readability unless the measured gain justifies extra complexity."
    ]

    lines = [
        f"# Performance Review: {args.hotspot}",
        "",
        f"- **Symptom type**: {args.symptom_type}",
        f"- **Why it is expensive**: {symptom['cause']}",
        "",
        "## Highest-Value Fixes First",
    ]
    lines.extend(f"- {item}" for item in candidate_fixes)
    lines.extend(["", "## Trade-offs"])
    lines.extend(f"- {item}" for item in tradeoffs)
    lines.extend(["", "## Measurement Plan"])
    lines.extend(f"- {item}" for item in measurement_plan)
    lines.extend(
        [
            "",
            "## Before / After Checklist",
            "- Compare the same workload before and after the change.",
            "- Check correctness, cancellation, and disposal semantics after optimization.",
            "- Record whether latency, throughput, allocation, or contention actually improved.",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a deterministic Markdown performance review based on a symptom type."
    )
    parser.add_argument("--hotspot", required=True, help="Hot path or hotspot name.")
    parser.add_argument(
        "--symptom-type",
        required=True,
        choices=sorted(SYMPTOM_MAP),
        help="Primary performance symptom class.",
    )
    parser.add_argument(
        "--fix", action="append", help="Override or add a candidate fix."
    )
    parser.add_argument(
        "--measure", action="append", help="Override or add a measurement step."
    )
    parser.add_argument(
        "--tradeoff",
        action="append",
        help="Add a complexity or readability trade-off note.",
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    args = parser.parse_args()

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(build_markdown(args) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
