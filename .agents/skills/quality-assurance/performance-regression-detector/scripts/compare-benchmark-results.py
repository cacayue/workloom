#!/usr/bin/env python3
"""Compare normalized benchmark results and flag regressions."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load_records(path: str) -> dict[str, dict]:
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    return {record["benchmark"]: record for record in payload.get("records", [])}


def percent_delta(baseline: float | None, candidate: float | None) -> float | None:
    if baseline in (None, 0) or candidate is None:
        return None
    return ((candidate - baseline) / baseline) * 100


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compare normalized benchmark results."
    )
    parser.add_argument("--baseline", required=True, help="Baseline normalized JSON")
    parser.add_argument("--candidate", required=True, help="Candidate normalized JSON")
    parser.add_argument(
        "--mean-threshold",
        type=float,
        default=5.0,
        help="Fail if mean time increases by at least this percentage.",
    )
    parser.add_argument(
        "--allocated-threshold",
        type=float,
        default=10.0,
        help="Fail if allocated bytes increase by at least this percentage.",
    )
    parser.add_argument(
        "--ops-drop-threshold",
        type=float,
        default=5.0,
        help="Fail if ops/sec decreases by at least this percentage.",
    )
    parser.add_argument("--output", required=True, help="Path to write comparison JSON")
    args = parser.parse_args()

    baseline = load_records(args.baseline)
    candidate = load_records(args.candidate)
    benchmark_names = sorted(set(baseline) | set(candidate))
    comparisons = []
    failures = []
    warnings = []

    for name in benchmark_names:
        baseline_record = baseline.get(name)
        candidate_record = candidate.get(name)
        if baseline_record is None or candidate_record is None:
            warnings.append(f"Benchmark missing on one side: {name}")
            continue

        base_metrics = baseline_record["metrics"]
        cand_metrics = candidate_record["metrics"]

        mean_delta = percent_delta(
            base_metrics.get("mean_ns"), cand_metrics.get("mean_ns")
        )
        allocated_delta = percent_delta(
            base_metrics.get("allocated_bytes"), cand_metrics.get("allocated_bytes")
        )
        ops_delta = percent_delta(
            base_metrics.get("ops_per_second"), cand_metrics.get("ops_per_second")
        )

        benchmark_failures = []
        if mean_delta is not None and mean_delta >= args.mean_threshold:
            benchmark_failures.append(
                f"mean_ns regression {mean_delta:.2f}% >= {args.mean_threshold:.2f}%"
            )
        if allocated_delta is not None and allocated_delta >= args.allocated_threshold:
            benchmark_failures.append(
                f"allocated_bytes regression {allocated_delta:.2f}% >= {args.allocated_threshold:.2f}%"
            )
        if ops_delta is not None and ops_delta <= -args.ops_drop_threshold:
            benchmark_failures.append(
                f"ops_per_second drop {abs(ops_delta):.2f}% >= {args.ops_drop_threshold:.2f}%"
            )

        if benchmark_failures:
            failures.extend([f"{name}: {item}" for item in benchmark_failures])

        comparisons.append(
            {
                "benchmark": name,
                "baseline": base_metrics,
                "candidate": cand_metrics,
                "deltas": {
                    "mean_percent": mean_delta,
                    "allocated_percent": allocated_delta,
                    "ops_percent": ops_delta,
                },
                "failed_checks": benchmark_failures,
            }
        )

    payload = {
        "passed": not failures,
        "thresholds": {
            "mean_percent": args.mean_threshold,
            "allocated_percent": args.allocated_threshold,
            "ops_drop_percent": args.ops_drop_threshold,
        },
        "comparisons": comparisons,
        "failures": failures,
        "warnings": warnings,
    }
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
