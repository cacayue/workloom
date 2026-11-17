#!/usr/bin/env python3
"""Extract useful metrics from PerfView or counter exports in JSON/CSV form."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

KEYWORDS = [
    "gc",
    "alloc",
    "cpu",
    "thread",
    "exception",
    "lock",
    "contention",
    "heap",
    "time",
]


def path_matches(path: str) -> bool:
    lower = path.lower()
    return any(keyword in lower for keyword in KEYWORDS)


def flatten_json(value, path: str, metrics: list[dict]) -> None:
    if isinstance(value, dict):
        for key, nested in value.items():
            next_path = f"{path}.{key}" if path else key
            flatten_json(nested, next_path, metrics)
    elif isinstance(value, list):
        for index, nested in enumerate(value):
            flatten_json(nested, f"{path}[{index}]", metrics)
    elif isinstance(value, (int, float)) and path_matches(path):
        metrics.append({"metric": path, "value": value})


def parse_json_file(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    metrics: list[dict] = []
    flatten_json(data, "", metrics)
    return metrics


def parse_csv_file(path: Path) -> list[dict]:
    metrics: list[dict] = []
    with path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        aggregates: dict[str, list[float]] = {}
        for row in reader:
            for key, raw_value in row.items():
                if not key or not path_matches(key):
                    continue
                try:
                    value = float(raw_value)
                except (TypeError, ValueError):
                    continue
                aggregates.setdefault(key, []).append(value)
        for key, values in aggregates.items():
            metrics.append(
                {
                    "metric": key,
                    "min": min(values),
                    "max": max(values),
                    "avg": round(sum(values) / len(values), 3),
                    "samples": len(values),
                }
            )
    return metrics


def build_indicators(metrics: list[dict]) -> list[str]:
    indicators: list[str] = []
    for metric in metrics:
        name = metric["metric"].lower()
        peak = metric.get("max", metric.get("value", 0))
        if "gc" in name and peak >= 10:
            indicators.append("high_gc_signal")
        if "cpu" in name and peak >= 80:
            indicators.append("high_cpu_signal")
        if ("alloc" in name or "heap" in name) and peak:
            indicators.append("allocation_or_heap_signal")
        if "contention" in name or "lock" in name:
            indicators.append("contention_signal")
        if "thread" in name:
            indicators.append("threading_signal")
    return sorted(set(indicators))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Parse PerfView/counter exports in JSON or CSV form."
    )
    parser.add_argument("input", help="Input JSON or CSV file.")
    parser.add_argument("--output", required=True, help="Output JSON path.")
    args = parser.parse_args()

    input_path = Path(args.input)
    metrics = (
        parse_json_file(input_path)
        if input_path.suffix.lower() == ".json"
        else parse_csv_file(input_path)
    )
    output = {
        "source": str(input_path),
        "metrics": metrics[:100],
        "indicators": build_indicators(metrics),
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
