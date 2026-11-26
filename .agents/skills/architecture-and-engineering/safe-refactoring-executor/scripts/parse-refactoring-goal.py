#!/usr/bin/env python3
"""Convert a refactoring goal into a structured micro-step plan."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


def split_steps(source: str, target: str) -> list[dict]:
    return [
        {
            "id": 1,
            "title": f"Introduce {target}",
            "description": f"Create the new type or module `{target}` next to `{source}`.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 2,
            "title": f"Move responsibilities from {source} to {target}",
            "description": f"Move fields, methods, or collaborators from `{source}` to `{target}` in the smallest possible slice.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 3,
            "title": f"Update callers to use {target}",
            "description": f"Change call sites so external code depends on `{target}` through explicit seams.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 4,
            "title": f"Remove obsolete logic from {source}",
            "description": f"Delete or simplify now-redundant logic left in `{source}` after all callers are green.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
    ]


def move_method_steps(method_name: str, source: str, target: str) -> list[dict]:
    return [
        {
            "id": 1,
            "title": f"Copy {method_name} to {target}",
            "description": f"Introduce `{method_name}` in `{target}` without changing callers yet.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 2,
            "title": f"Redirect callers to {target}.{method_name}",
            "description": f"Move one caller slice at a time from `{source}` to `{target}`.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 3,
            "title": f"Remove legacy {method_name} from {source}",
            "description": f"Delete the old implementation from `{source}` once all callers are green.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
    ]


def generic_steps(goal: str) -> list[dict]:
    return [
        {
            "id": 1,
            "title": "Capture current behavior",
            "description": f"Identify or add characterization coverage for: {goal}",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 2,
            "title": "Perform the smallest structural move",
            "description": "Apply one mechanical change that reduces coupling without changing runtime behavior.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 3,
            "title": "Move the next slice",
            "description": "Repeat with the next behavior-preserving slice only if the previous step is green.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
        {
            "id": 4,
            "title": "Clean up obsolete paths",
            "description": "Remove dead code or redundant adapters after all callers have been migrated.",
            "verification": "Run the existing test command.",
            "commands": [],
            "touched_files": [],
        },
    ]


def build_plan(goal: str) -> dict:
    text = goal.strip()
    lower = text.lower()

    split_match = re.search(
        r"split\s+(?P<source>[A-Za-z_][\w]*)\s+(?:aggregate|class|module)?\s*(?:into|to)\s+(?P<target>[A-Za-z_][\w]*)",
        text,
        re.IGNORECASE,
    )
    extract_match = re.search(
        r"extract\s+(?P<target>[A-Za-z_][\w]*)\s+(?:from|out of)\s+(?P<source>[A-Za-z_][\w]*)",
        text,
        re.IGNORECASE,
    )
    move_method_match = re.search(
        r"move\s+(?P<method>[A-Za-z_][\w]*)\s+method\s+from\s+(?P<source>[A-Za-z_][\w]*)\s+to\s+(?P<target>[A-Za-z_][\w]*)",
        text,
        re.IGNORECASE,
    )

    if split_match:
        source = split_match.group("source")
        target = split_match.group("target")
        pattern = "split_type"
        steps = split_steps(source, target)
        confidence = "medium"
    elif extract_match:
        source = extract_match.group("source")
        target = extract_match.group("target")
        pattern = "extract_type"
        steps = split_steps(source, target)
        confidence = "medium"
    elif move_method_match:
        pattern = "move_method"
        steps = move_method_steps(
            move_method_match.group("method"),
            move_method_match.group("source"),
            move_method_match.group("target"),
        )
        confidence = "high"
    elif "polymorphism" in lower or "strategy" in lower or "switch" in lower:
        pattern = "replace_conditional"
        steps = [
            {
                "id": 1,
                "title": "Add characterization coverage",
                "description": "Capture each branch as a characterization test before changing structure.",
                "verification": "Run the existing test command.",
                "commands": [],
                "touched_files": [],
            },
            {
                "id": 2,
                "title": "Introduce abstraction",
                "description": "Create an interface or base type for the branch behavior.",
                "verification": "Run the existing test command.",
                "commands": [],
                "touched_files": [],
            },
            {
                "id": 3,
                "title": "Move one branch at a time",
                "description": "Extract branch logic into concrete implementations incrementally.",
                "verification": "Run the existing test command.",
                "commands": [],
                "touched_files": [],
            },
            {
                "id": 4,
                "title": "Replace the conditional",
                "description": "Swap the remaining switch/if-else call site for polymorphic dispatch once all branches are green.",
                "verification": "Run the existing test command.",
                "commands": [],
                "touched_files": [],
            },
        ]
        confidence = "medium"
    else:
        pattern = "generic_refactor"
        steps = generic_steps(text)
        confidence = "low"

    return {
        "goal": text,
        "pattern": pattern,
        "confidence": confidence,
        "notes": [
            "Populate each step's `commands` array before running execute-step.py or safe-refactor.py in execute mode.",
            "Keep one behavior-preserving move per step.",
        ],
        "steps": steps,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build a structured micro-step refactoring plan from a natural-language goal."
    )
    parser.add_argument(
        "--goal", required=True, help="Natural-language refactoring goal."
    )
    parser.add_argument(
        "--output", required=True, help="Path to write the resulting plan JSON."
    )
    args = parser.parse_args()

    plan = build_plan(args.goal)
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
