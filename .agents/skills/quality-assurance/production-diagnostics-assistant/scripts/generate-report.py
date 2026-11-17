#!/usr/bin/env python3
"""Generate a Markdown incident diagnosis from parsed diagnostic artifacts."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load_json(path: str | None) -> dict:
    if not path:
        return {}
    return json.loads(Path(path).read_text(encoding="utf-8"))


def determine_candidates(metrics: dict, dump: dict, logs: dict) -> list[dict]:
    candidates = []
    metric_indicators = set(metrics.get("indicators", []))
    dump_indicators = set(dump.get("indicators", []))
    log_keywords = logs.get("keywords", {})

    if (
        "high_gc_signal" in metric_indicators
        or "allocation_or_heap_signal" in metric_indicators
    ):
        evidence = ["Perf/counter export shows GC or allocation pressure."]
        if dump.get("top_types"):
            evidence.append(
                f"Dump summary highlights retained types such as {dump['top_types'][0].get('type', 'unknown')}."
            )
        candidates.append(
            {
                "title": "GC pressure or LOH fragmentation",
                "confidence": 2 + (1 if dump.get("top_types") else 0),
                "evidence": evidence,
                "remediation": [
                    "Reduce large transient allocations.",
                    "Consider pooling buffers or builders.",
                    "Validate with a before/after benchmark or trace.",
                ],
            }
        )

    if (
        log_keywords.get("threadpool")
        or log_keywords.get("starvation")
        or "threadpool_signal" in dump_indicators
    ):
        candidates.append(
            {
                "title": "Thread-pool starvation or blocking waits",
                "confidence": 2 + (1 if log_keywords.get("timeout") else 0),
                "evidence": [
                    "Logs or dump indicators suggest blocked worker threads or starvation.",
                    "Timeouts commonly co-occur with blocked async flows.",
                ],
                "remediation": [
                    "Remove sync-over-async patterns such as `.Result` or `.Wait()`.",
                    "Look for long blocking calls on request paths.",
                    "Capture counters for queue length and thread-pool growth.",
                ],
            }
        )

    if "blocking_signal" in dump_indicators or log_keywords.get("deadlock"):
        candidates.append(
            {
                "title": "Lock contention or deadlock",
                "confidence": 2
                + (1 if "contention_signal" in metric_indicators else 0),
                "evidence": [
                    "Dump/log evidence points to lock waits, monitor contention, or deadlock symptoms."
                ],
                "remediation": [
                    "Audit lock ordering and long critical sections.",
                    "Prefer async-friendly coordination primitives where applicable.",
                    "Capture a second artifact to confirm the blocking chain.",
                ],
            }
        )

    if dump.get("top_types") and (
        log_keywords.get("outofmemory") or "large_object_heap_signal" in dump_indicators
    ):
        candidates.append(
            {
                "title": "Memory leak or retained-object growth",
                "confidence": 2 + (1 if log_keywords.get("outofmemory") else 0),
                "evidence": [
                    "Retained-type summary indicates memory concentration in a few object families.",
                    "Logs mention out-of-memory or sustained growth symptoms.",
                ],
                "remediation": [
                    "Inspect disposal and event unsubscription paths.",
                    "Review caches and long-lived collections.",
                    "Compare multiple dumps if possible to confirm growth.",
                ],
            }
        )

    if not candidates:
        candidates.append(
            {
                "title": "Insufficient evidence for a strong root-cause claim",
                "confidence": 1,
                "evidence": [
                    "Available inputs do not yet align on one dominant failure mode."
                ],
                "remediation": [
                    "Collect one more focused artifact such as a longer counter trace, a second dump summary, or log excerpts around the incident window."
                ],
            }
        )

    return sorted(candidates, key=lambda item: item["confidence"], reverse=True)


def confidence_label(score: int) -> str:
    if score >= 3:
        return "High"
    if score == 2:
        return "Medium"
    return "Low"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a Markdown incident diagnosis from parsed artifacts."
    )
    parser.add_argument("--metrics", help="JSON output from parse-perfview.py")
    parser.add_argument("--dump", help="JSON output from analyze-dump.py")
    parser.add_argument("--logs", help="JSON output from correlate-logs.py")
    parser.add_argument(
        "--title", default="Production Diagnostic Report", help="Report title."
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    args = parser.parse_args()

    metrics = load_json(args.metrics)
    dump = load_json(args.dump)
    logs = load_json(args.logs)
    candidates = determine_candidates(metrics, dump, logs)
    top = candidates[0]

    lines = [
        f"# {args.title}",
        "",
        "## Summary",
        f"- Likely issue: **{top['title']}**",
        f"- Confidence: **{confidence_label(top['confidence'])}**",
        f"- Inputs: metrics={'yes' if metrics else 'no'}, dump={'yes' if dump else 'no'}, logs={'yes' if logs else 'no'}",
        "",
        "## Ranked hypotheses",
    ]
    for candidate in candidates:
        lines.append(f"### {candidate['title']}")
        lines.append(f"- Confidence: {confidence_label(candidate['confidence'])}")
        lines.append("- Evidence:")
        for item in candidate["evidence"]:
            lines.append(f"  - {item}")
        lines.append("- Remediation:")
        for item in candidate["remediation"]:
            lines.append(f"  - {item}")
        lines.append("")

    lines.extend(
        [
            "## Follow-up collection",
            "- Redact secrets, credentials, tokens, and PII before attaching raw logs or dumps to reports.",
            "- Prefer the smallest next artifact that can confirm or falsify the top hypothesis.",
            "- Re-run the report after collecting the next artifact instead of overclaiming from weak data.",
        ]
    )

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
