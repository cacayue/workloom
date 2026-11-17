#!/usr/bin/env python3
"""Analyze text or JSON summaries exported from dump-analysis tooling."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

TYPE_SIZE_RE = re.compile(
    r"(?P<type>[A-Za-z0-9_\.\[\]`<>]+).*?(?P<size>\d+(?:\.\d+)?)\s*(?P<unit>GB|MB|KB|B)",
    re.IGNORECASE,
)
COUNT_RE = re.compile(r"(?P<count>\d+)\s+(?:instances|objects|count)", re.IGNORECASE)


def to_bytes(value: float, unit: str) -> int:
    multipliers = {"b": 1, "kb": 1024, "mb": 1024**2, "gb": 1024**3}
    return int(value * multipliers[unit.lower()])


def parse_json_summary(data: dict) -> tuple[list[dict], list[str]]:
    types = []
    indicators = []
    for key, value in data.items():
        lower = str(key).lower()
        if lower in {"types", "top_types", "heap"} and isinstance(value, list):
            for item in value:
                if isinstance(item, dict):
                    types.append(item)
        if lower in {"deadlock", "blocking", "locks", "finalizer_queue"} and value:
            indicators.append(f"{lower}_signal")
    return types[:20], sorted(set(indicators))


def parse_text_summary(text: str) -> tuple[list[dict], list[str]]:
    types = []
    indicators = []
    for line in text.splitlines():
        match = TYPE_SIZE_RE.search(line)
        if match:
            size_bytes = to_bytes(float(match.group("size")), match.group("unit"))
            count_match = COUNT_RE.search(line)
            types.append(
                {
                    "type": match.group("type"),
                    "size_bytes": size_bytes,
                    "count": int(count_match.group("count")) if count_match else None,
                    "source_line": line.strip(),
                }
            )
        lower = line.lower()
        if "large object heap" in lower or "loh" in lower:
            indicators.append("large_object_heap_signal")
        if "deadlock" in lower or "monitor" in lower or "waiting on lock" in lower:
            indicators.append("blocking_signal")
        if "finalizer" in lower:
            indicators.append("finalizer_signal")
        if "threadpool" in lower:
            indicators.append("threadpool_signal")
    types.sort(key=lambda item: item.get("size_bytes", 0), reverse=True)
    return types[:20], sorted(set(indicators))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Analyze exported dump summaries in text or JSON form."
    )
    parser.add_argument("input", help="Input summary file (.json, .txt, .log).")
    parser.add_argument("--output", required=True, help="Output JSON path.")
    args = parser.parse_args()

    input_path = Path(args.input)
    if input_path.suffix.lower() == ".json":
        data = json.loads(input_path.read_text(encoding="utf-8"))
        top_types, indicators = parse_json_summary(data)
    else:
        top_types, indicators = parse_text_summary(
            input_path.read_text(encoding="utf-8", errors="replace")
        )

    output = {
        "source": str(input_path),
        "top_types": top_types,
        "indicators": indicators,
    }
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
