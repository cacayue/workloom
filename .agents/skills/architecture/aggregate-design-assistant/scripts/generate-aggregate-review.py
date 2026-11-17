#!/usr/bin/env python3
"""Generate a deterministic aggregate review and optional C# starter skeleton."""

from __future__ import annotations

import argparse
import re
from pathlib import Path


def pascal_case(value: str) -> str:
    tokens = [
        token for token in value.replace("-", " ").replace("_", " ").split() if token
    ]
    return "".join(token[:1].upper() + token[1:] for token in tokens) or value


def behavior_stub_name(invariant: str, index: int) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9]+", " ", invariant).strip()
    tokens = [token for token in cleaned.split() if token]
    meaningful_tokens = [token for token in tokens if len(token) > 2][:6]
    if not meaningful_tokens:
        return f"EnforceInvariant{index}"
    return "Enforce" + "".join(
        token[:1].upper() + token[1:] for token in meaningful_tokens
    )


def build_markdown(args: argparse.Namespace) -> str:
    invariants = args.invariant or ["TODO: Add invariant"]
    inside = args.inside or [f"{args.root} state"]
    outside = args.outside or ["TODO: External references by identity or event"]
    risks = args.risk or ["TODO: Add contention or lifecycle risk"]
    entities = args.entity or ["TODO: Add child entity if needed"]
    value_objects = args.value_object or ["TODO: Add value object if needed"]

    lines = [
        f"# Aggregate Review: {args.root}",
        "",
        "## Candidate Aggregate Root",
        f"- **Name**: {args.root}",
        f"- **Consistency model**: {args.consistency}",
        "",
        "## Atomic Invariants",
    ]
    lines.extend(f"- {item}" for item in invariants)
    lines.extend(["", "## Inside Boundary"])
    lines.extend(f"- {item}" for item in inside)
    lines.extend(["", "## Outside Boundary"])
    lines.extend(f"- {item}" for item in outside)
    lines.extend(["", "## Child Entities"])
    lines.extend(f"- {item}" for item in entities)
    lines.extend(["", "## Value Objects"])
    lines.extend(f"- {item}" for item in value_objects)
    lines.extend(["", "## Hotspot / Contention Risks"])
    lines.extend(f"- {item}" for item in risks)
    lines.extend(
        [
            "",
            "## Review Questions",
            "- Which invariant forces this boundary to stay whole?",
            "- What would become simpler if one concept moved outside by identity or event?",
            "- What contention appears under peak write load?",
            "",
        ]
    )
    return "\n".join(lines)


def build_csharp(args: argparse.Namespace) -> str:
    namespace = args.namespace
    root_name = pascal_case(args.root)
    invariants = args.invariant or []
    entity_names = [pascal_case(item) for item in (args.entity or []) if item.strip()]
    value_object_names = [
        pascal_case(item) for item in (args.value_object or []) if item.strip()
    ]
    backing_fields = [
        f"    private readonly List<{entity}> _{entity.lower()}s = new();"
        for entity in entity_names
    ]
    exposed_collections = [
        f"    public IReadOnlyCollection<{entity}> {entity}s => _{entity.lower()}s;"
        for entity in entity_names
    ]
    methods = [
        "    // Scaffold only: replace these invariant stubs with real aggregate behavior methods.",
        "    public void EnforceInvariants()",
        "    {",
        "        // TODO: Coordinate explicit invariant checks or delegate to behavior methods below.",
        "    }",
    ]
    for index, invariant in enumerate(invariants, start=1):
        methods.extend(
            [
                "",
                f"    public void {behavior_stub_name(invariant, index)}()",
                "    {",
                f"        // TODO: {invariant}",
                "    }",
            ]
        )

    lines = [
        f"namespace {namespace};",
        "",
        "using System;",
        "using System.Collections.Generic;",
        "",
        f"public sealed class {root_name}",
        "{",
        f"    public Guid Id {{ get; private set; }} = Guid.NewGuid();",
    ]
    lines.extend(
        backing_fields or [f"    // TODO: Add child entities for {root_name}."]
    )
    lines.append("")
    lines.extend(exposed_collections)
    if exposed_collections:
        lines.append("")
    lines.extend(methods)
    lines.append("}")

    for entity in entity_names:
        lines.extend(
            [
                "",
                f"public sealed class {entity}",
                "{",
                "    // TODO: Add child-entity behavior.",
                "}",
            ]
        )

    for value_object in value_object_names:
        lines.extend(
            [
                "",
                f"public sealed record {value_object};",
            ]
        )

    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate an aggregate review Markdown file and optional C# skeleton."
    )
    parser.add_argument("--root", required=True, help="Aggregate root name.")
    parser.add_argument("--invariant", action="append", help="Atomic invariant.")
    parser.add_argument("--inside", action="append", help="Item kept inside boundary.")
    parser.add_argument(
        "--outside", action="append", help="Item kept outside boundary."
    )
    parser.add_argument("--entity", action="append", help="Child entity name.")
    parser.add_argument("--value-object", action="append", help="Value object name.")
    parser.add_argument(
        "--consistency",
        default="Strong consistency inside aggregate; eventual consistency across aggregates.",
        help="Consistency statement for the review.",
    )
    parser.add_argument("--risk", action="append", help="Risk or contention note.")
    parser.add_argument(
        "--namespace",
        default="DomainModel",
        help="Namespace for the optional C# output.",
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    parser.add_argument(
        "--csharp-output", help="Optional path for a generated C# starter skeleton."
    )
    args = parser.parse_args()

    markdown_output = Path(args.output)
    markdown_output.parent.mkdir(parents=True, exist_ok=True)
    markdown_output.write_text(build_markdown(args) + "\n", encoding="utf-8")

    if args.csharp_output:
        csharp_output = Path(args.csharp_output)
        csharp_output.parent.mkdir(parents=True, exist_ok=True)
        csharp_output.write_text(build_csharp(args), encoding="utf-8")


if __name__ == "__main__":
    main()
