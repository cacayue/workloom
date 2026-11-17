#!/usr/bin/env python3
"""Normalize benchmark outputs from JSON, CSV/TSV, or Markdown into a common schema."""

from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path

NAME_KEYS = [
    "Benchmark",
    "FullName",
    "DisplayInfo",
    "WorkloadMethodDisplayInfo",
    "Method",
    "Name",
]
METRIC_ALIASES = {
    "mean_ns": ["Mean", "MeanNs", "Mean (ns)", "Mean(ns)"],
    "error_ns": ["Error", "ErrorNs", "Error (ns)"],
    "stddev_ns": ["StdDev", "StdDevNs", "StdDev (ns)"],
    "median_ns": ["Median", "MedianNs", "Median (ns)"],
    "allocated_bytes": [
        "Allocated",
        "AllocatedBytes",
        "Allocated Bytes",
        "BytesAllocatedPerOperation",
    ],
    "ops_per_second": [
        "OperationsPerSecond",
        "OpsPerSecond",
        "Ops/s",
        "Op/s",
        "Throughput",
    ],
    "gen0": ["Gen0", "Gen 0"],
    "gen1": ["Gen1", "Gen 1"],
    "gen2": ["Gen2", "Gen 2"],
}
NUMBER_RE = re.compile(r"-?\d+(?:,\d{3})*(?:\.\d+)?")


def parse_number(value: object) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    match = NUMBER_RE.search(text)
    if not match:
        return None
    return float(match.group(0).replace(",", ""))


def parse_time_ns(value: object) -> float | None:
    if value is None:
        return None
    text = str(value).strip().lower()
    number = parse_number(text)
    if number is None:
        return None
    if " ms" in text or text.endswith("ms"):
        return number * 1_000_000
    if " us" in text or "µs" in text or text.endswith("us"):
        return number * 1_000
    if (
        text.endswith("s")
        and not text.endswith("ns")
        and not text.endswith("ms")
        and not text.endswith("us")
    ):
        return number * 1_000_000_000
    return number


def parse_bytes(value: object) -> float | None:
    if value is None:
        return None
    text = str(value).strip().lower()
    number = parse_number(text)
    if number is None:
        return None
    if "kb" in text:
        return number * 1024
    if "mb" in text:
        return number * 1024 * 1024
    if "gb" in text:
        return number * 1024 * 1024 * 1024
    return number


def flatten(value: object, prefix: str = "") -> dict[str, object]:
    flattened: dict[str, object] = {}
    if isinstance(value, dict):
        for key, item in value.items():
            nested_prefix = f"{prefix}.{key}" if prefix else str(key)
            flattened.update(flatten(item, nested_prefix))
    else:
        flattened[prefix] = value
    return flattened


def find_metric(flat_row: dict[str, object], aliases: list[str]) -> object | None:
    alias_set = {alias.lower() for alias in aliases}
    for key, value in flat_row.items():
        terminal = key.split(".")[-1].lower()
        if terminal in alias_set:
            return value
    return None


def benchmark_name(flat_row: dict[str, object]) -> str | None:
    for key, value in flat_row.items():
        terminal = key.split(".")[-1]
        if terminal in NAME_KEYS and value:
            return str(value)
    return None


def normalize_row(row: dict[str, object], source_name: str) -> dict | None:
    flat_row = flatten(row)
    name = benchmark_name(flat_row)
    if not name:
        return None

    metrics = {
        "mean_ns": parse_time_ns(find_metric(flat_row, METRIC_ALIASES["mean_ns"])),
        "error_ns": parse_time_ns(find_metric(flat_row, METRIC_ALIASES["error_ns"])),
        "stddev_ns": parse_time_ns(find_metric(flat_row, METRIC_ALIASES["stddev_ns"])),
        "median_ns": parse_time_ns(find_metric(flat_row, METRIC_ALIASES["median_ns"])),
        "allocated_bytes": parse_bytes(
            find_metric(flat_row, METRIC_ALIASES["allocated_bytes"])
        ),
        "ops_per_second": parse_number(
            find_metric(flat_row, METRIC_ALIASES["ops_per_second"])
        ),
        "gen0": parse_number(find_metric(flat_row, METRIC_ALIASES["gen0"])),
        "gen1": parse_number(find_metric(flat_row, METRIC_ALIASES["gen1"])),
        "gen2": parse_number(find_metric(flat_row, METRIC_ALIASES["gen2"])),
    }

    if not any(value is not None for value in metrics.values()):
        return None

    return {
        "benchmark": name,
        "source": source_name,
        "metrics": metrics,
        "raw": row,
    }


def rows_from_json(path: Path) -> list[dict[str, object]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    rows: list[dict[str, object]] = []

    def visit(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                visit(item)
        elif isinstance(node, dict):
            rows.append(node)
            for item in node.values():
                visit(item)

    visit(payload)
    return rows


def rows_from_delimited(path: Path, delimiter: str) -> list[dict[str, object]]:
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle, delimiter=delimiter)
        return [dict(row) for row in reader]


def rows_from_markdown(path: Path) -> list[dict[str, object]]:
    lines = [
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip().startswith("|")
    ]
    if len(lines) < 2:
        return []
    headers = [cell.strip() for cell in lines[0].strip("|").split("|")]
    rows: list[dict[str, object]] = []
    for line in lines[2:]:
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) != len(headers):
            continue
        rows.append(dict(zip(headers, cells)))
    return rows


def load_rows(path: Path) -> list[dict[str, object]]:
    suffix = path.suffix.lower()
    if suffix == ".json":
        return rows_from_json(path)
    if suffix in {".csv"}:
        return rows_from_delimited(path, ",")
    if suffix in {".tsv"}:
        return rows_from_delimited(path, "\t")
    return rows_from_markdown(path)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Normalize benchmark results into a common JSON schema."
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Benchmark artifact path (.json, .csv, .tsv, .md)",
    )
    parser.add_argument("--label", help="Optional label for the benchmark artifact.")
    parser.add_argument(
        "--output", required=True, help="Path to write normalized JSON output."
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    label = args.label or input_path.stem
    records = []
    for row in load_rows(input_path):
        normalized = normalize_row(row, label)
        if normalized:
            records.append(normalized)

    payload = {
        "label": label,
        "input": str(input_path),
        "records": records,
    }
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
