#!/usr/bin/env python3
"""Summarize structured or plain-text logs into incident indicators."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

TIMESTAMP_RE = re.compile(r"(?P<timestamp>\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2})")
LEVEL_RE = re.compile(r"\b(INFO|WARN|WARNING|ERROR|FATAL|DEBUG|TRACE)\b", re.IGNORECASE)
EXCEPTION_RE = re.compile(r"\b([A-Za-z0-9_]+Exception)\b")
KEYWORDS = [
    "timeout",
    "deadlock",
    "outofmemory",
    "threadpool",
    "starvation",
    "gc",
    "contention",
]


def extract_line_payload(line: str) -> tuple[str | None, str, str | None]:
    stripped = line.strip()
    if not stripped:
        return None, "", None
    if stripped.startswith("{"):
        try:
            data = json.loads(stripped)
        except json.JSONDecodeError:
            pass
        else:
            timestamp = data.get("timestamp") or data.get("@t")
            message = str(data.get("message") or data.get("@m") or stripped)
            level = str(data.get("level") or data.get("@l") or "")
            return timestamp, message, level or None
    timestamp_match = TIMESTAMP_RE.search(stripped)
    level_match = LEVEL_RE.search(stripped)
    return (
        timestamp_match.group("timestamp") if timestamp_match else None,
        stripped,
        level_match.group(1).upper() if level_match else None,
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Correlate log lines into error and symptom indicators."
    )
    parser.add_argument(
        "input", help="Path to JSONL, text log, or structured log file."
    )
    parser.add_argument("--output", required=True, help="Output JSON path.")
    args = parser.parse_args()

    level_counts = Counter()
    exception_counts = Counter()
    keyword_counts = Counter()
    time_buckets = Counter()

    for line in (
        Path(args.input).read_text(encoding="utf-8", errors="replace").splitlines()
    ):
        timestamp, message, level = extract_line_payload(line)
        if not message:
            continue
        if level:
            level_counts[level] += 1
        for exception in EXCEPTION_RE.findall(message):
            exception_counts[exception] += 1
        lowered = message.lower()
        for keyword in KEYWORDS:
            if keyword in lowered:
                keyword_counts[keyword] += 1
        if timestamp:
            time_buckets[timestamp] += 1

    output = {
        "source": args.input,
        "levels": dict(level_counts),
        "exceptions": dict(exception_counts.most_common(10)),
        "keywords": dict(keyword_counts),
        "busy_minutes": [
            {"minute": minute, "count": count}
            for minute, count in time_buckets.most_common(10)
        ],
    }
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
