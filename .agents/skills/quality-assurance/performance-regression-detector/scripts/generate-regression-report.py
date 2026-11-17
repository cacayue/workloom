#!/usr/bin/env python3
"""Render a Markdown report from benchmark comparison JSON."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def fmt(value: float | None, digits: int = 2) -> str:
    if value is None:
        return "n/a"
    return f"{value:.{digits}f}"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a Markdown regression report."
    )
    parser.add_argument(
        "--comparison", required=True, help="JSON from compare-benchmark-results.py"
    )
    parser.add_argument("--output", required=True, help="Path to write Markdown report")
    args = parser.parse_args()

    comparison = json.loads(Path(args.comparison).read_text(encoding="utf-8"))
    lines = [
        "# Performance Regression Report",
        "",
        f"- **Status**: {'PASS' if comparison.get('passed') else 'FAIL'}",
        f"- **Mean threshold**: {comparison['thresholds']['mean_percent']}%",
        f"- **Allocated threshold**: {comparison['thresholds']['allocated_percent']}%",
        f"- **Ops/sec drop threshold**: {comparison['thresholds']['ops_drop_percent']}%",
        "",
        "## Comparison Summary",
        "| Benchmark | Mean Δ % | Allocated Δ % | Ops Δ % | Failed Checks |",
        "|---|---:|---:|---:|---|",
    ]

    for item in comparison.get("comparisons", []):
        failed_checks = "; ".join(item.get("failed_checks", [])) or "none"
        lines.append(
            f"| {item['benchmark']} | {fmt(item['deltas'].get('mean_percent'))} | {fmt(item['deltas'].get('allocated_percent'))} | {fmt(item['deltas'].get('ops_percent'))} | {failed_checks} |"
        )

    if comparison.get("failures"):
        lines.extend(["", "## Failures"])
        lines.extend([f"- {failure}" for failure in comparison["failures"]])

    if comparison.get("warnings"):
        lines.extend(["", "## Warnings"])
        lines.extend([f"- {warning}" for warning in comparison["warnings"]])

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
