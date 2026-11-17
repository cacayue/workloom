#!/usr/bin/env python3
"""Generate a JSON test matrix from extracted .NET target metadata."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load_analysis(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def numeric_or_textual(parameter_type: str) -> bool:
    lowered = parameter_type.lower()
    return any(
        token in lowered
        for token in [
            "int",
            "long",
            "decimal",
            "double",
            "float",
            "string",
            "guid",
            "datetime",
        ]
    )


def build_cases(class_name: str, method: dict) -> list[dict]:
    method_name = method["name"]
    cases = [
        {
            "id": f"{class_name}.{method_name}.happy-path",
            "title": f"{method_name} succeeds for a valid request",
            "kind": "happy_path",
            "priority": "high",
            "reason": "Every public method needs one baseline success scenario.",
        }
    ]

    if method["parameters"] and any(
        numeric_or_textual(item["type"]) for item in method["parameters"]
    ):
        cases.append(
            {
                "id": f"{class_name}.{method_name}.boundary-values",
                "title": f"{method_name} handles boundary input values",
                "kind": "boundary",
                "priority": "high",
                "reason": "Parameters suggest range or empty-value handling should be exercised.",
            }
        )

    if method["exception_hints"]:
        cases.append(
            {
                "id": f"{class_name}.{method_name}.exception-path",
                "title": f"{method_name} throws or surfaces the expected failure",
                "kind": "exception",
                "priority": "high",
                "reason": f"Detected throw hints: {', '.join(method['exception_hints'])}.",
            }
        )

    if method["dependency_usages"]:
        cases.append(
            {
                "id": f"{class_name}.{method_name}.dependency-interaction",
                "title": f"{method_name} drives the expected collaborator behavior",
                "kind": "dependency_interaction",
                "priority": "medium",
                "reason": f"Method appears to use constructor seams: {', '.join(method['dependency_usages'])}.",
            }
        )

    if (
        method["branch_signals"].get("if", 0)
        + method["branch_signals"].get("switch", 0)
        > 1
    ):
        cases.append(
            {
                "id": f"{class_name}.{method_name}.characterization-branching",
                "title": f"{method_name} preserves current branching behavior",
                "kind": "characterization",
                "priority": "medium",
                "reason": "Multiple branch signals suggest behavior worth locking down before refactoring.",
            }
        )

    if method["is_async"]:
        cases.append(
            {
                "id": f"{class_name}.{method_name}.async-failure",
                "title": f"{method_name} handles asynchronous completion or failure correctly",
                "kind": "async",
                "priority": "medium",
                "reason": "Async methods should have at least one awaited completion/failure scenario.",
            }
        )

    return cases


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a JSON test matrix for .NET source targets."
    )
    parser.add_argument(
        "--analysis", required=True, help="JSON from extract-dotnet-test-targets.py"
    )
    parser.add_argument(
        "--output", required=True, help="Path to write JSON matrix output"
    )
    args = parser.parse_args()

    analysis = load_analysis(args.analysis)
    matrix: list[dict] = []

    for source in analysis.get("sources", []):
        for class_info in source.get("classes", []):
            matrix.append(
                {
                    "class": class_info["name"],
                    "namespace": class_info["namespace"],
                    "file": source["file"],
                    "constructor_dependencies": class_info.get(
                        "constructor_dependencies", []
                    ),
                    "methods": [
                        {
                            "name": method["name"],
                            "is_async": method["is_async"],
                            "parameters": method["parameters"],
                            "exception_hints": method["exception_hints"],
                            "cases": build_cases(class_info["name"], method),
                        }
                        for method in class_info.get("methods", [])
                    ],
                }
            )

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps({"matrix": matrix}, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
