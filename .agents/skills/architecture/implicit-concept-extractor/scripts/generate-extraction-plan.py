#!/usr/bin/env python3
"""Generate a deterministic concept-extraction plan from a smell type."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import TypedDict


class SmellDefinition(TypedDict):
    abstraction: str
    why: str
    steps: list[str]


SMELL_MAP: dict[str, SmellDefinition] = {
    "repeated-switch": {
        "abstraction": "Strategy or policy object",
        "why": "Repeated branching usually means rule variants exist but have no named home.",
        "steps": [
            "Add characterization tests for each branch.",
            "Name the shared decision concept.",
            "Introduce an interface or policy type.",
            "Move one branch at a time into concrete implementations.",
            "Replace the remaining switch with dispatch through the new abstraction.",
        ],
    },
    "primitive-obsession": {
        "abstraction": "Value object",
        "why": "Rules are attached to raw strings, numbers, or flags instead of a domain concept.",
        "steps": [
            "Identify the primitives that always travel together.",
            "Protect current behavior with tests.",
            "Introduce a named value object with validation rules.",
            "Replace constructor or method parameters incrementally.",
            "Delete leftover magic values once callers are migrated.",
        ],
    },
    "data-clump": {
        "abstraction": "Parameter object or domain record",
        "why": "A cluster of values keeps moving together, which means the model is missing a concept boundary.",
        "steps": [
            "List the parameters that always appear together.",
            "Introduce a named object that groups them coherently.",
            "Move validation into the new object.",
            "Update one call site at a time.",
            "Collapse duplicate helper code into the new concept.",
        ],
    },
    "scattered-validation": {
        "abstraction": "Specification or domain policy",
        "why": "Validation repeated across layers suggests one business rule has many accidental copies.",
        "steps": [
            "Inventory every copy of the validation rule.",
            "Write characterization tests for accepted and rejected cases.",
            "Introduce a specification or policy with the shared rule.",
            "Repoint callers one layer at a time.",
            "Delete the duplicated validations after the shared policy is adopted.",
        ],
    },
    "flag-explosion": {
        "abstraction": "State or policy concept",
        "why": "Multiple booleans often mean lifecycle or rule states are being encoded indirectly.",
        "steps": [
            "List what each flag combination actually means in business language.",
            "Name the lifecycle or rule family.",
            "Introduce a state or policy abstraction.",
            "Move one behavior slice behind the new abstraction.",
            "Remove impossible flag combinations from callers.",
        ],
    },
    "magic-values": {
        "abstraction": "Named value object or policy vocabulary",
        "why": "Magic constants hide business meaning and make rules hard to change safely.",
        "steps": [
            "Catalog the repeated constants and where they influence behavior.",
            "Replace one constant family with a named concept.",
            "Move the rule explanation next to the new concept.",
            "Update callers incrementally.",
            "Delete remaining literals once the named concept is in place.",
        ],
    },
}


def build_markdown(args: argparse.Namespace) -> str:
    smell = SMELL_MAP[args.smell_type]
    evidence = args.evidence or ["TODO: Add evidence path or repeated rule example."]
    benefits = args.benefit or [
        "Improves readability",
        "Improves change isolation",
        "Improves testability",
    ]

    lines = [
        f"# Extraction Plan: {args.concept_name}",
        "",
        f"- **Smell type**: {args.smell_type}",
        f"- **Recommended abstraction**: {smell['abstraction']}",
        f"- **Why**: {smell['why']}",
        "",
        "## Evidence",
    ]
    lines.extend(f"- {item}" for item in evidence)
    lines.extend(["", "## Staged Plan"])
    steps = smell["steps"]
    lines.extend(f"{index}. {step}" for index, step in enumerate(steps, start=1))
    lines.extend(["", "## Expected Benefits"])
    lines.extend(f"- {item}" for item in benefits)
    lines.extend(
        [
            "",
            "## Verification Prompts",
            "- Which tests protect the current behavior before extraction?",
            "- Which caller moves first with the lowest risk?",
            "- Which duplicated logic should disappear once the new concept exists?",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a concept-extraction Markdown plan from a deterministic smell mapping."
    )
    parser.add_argument("--concept-name", required=True, help="Target concept name.")
    parser.add_argument(
        "--smell-type",
        required=True,
        choices=sorted(SMELL_MAP),
        help="Type of smell being converted into an explicit concept.",
    )
    parser.add_argument(
        "--evidence", action="append", help="Evidence path or repeated rule example."
    )
    parser.add_argument(
        "--benefit", action="append", help="Expected benefit from extraction."
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    args = parser.parse_args()

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(build_markdown(args) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
