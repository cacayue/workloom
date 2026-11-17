#!/usr/bin/env python3
"""Render a phased migration roadmap from structured JSON facts.

This helper stays deterministic: the same input facts always produce the same
Markdown output. It only uses the Python standard library.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parent.parent
TEMPLATE_PATH = ROOT / "assets" / "templates" / "migration-roadmap.template.md"
DEFAULT_OUTPUT_NAME = "migration-roadmap.md"

DEFAULT_TEMPLATE = """# {{TITLE}}

## Summary
{{SUMMARY}}

## Assumptions
{{ASSUMPTIONS}}

## Bounded context candidates
{{CONTEXT_TABLE}}

## Recommended extraction order
{{EXTRACTION_ORDER}}

## Phased roadmap
{{PHASES}}

## Anticorruption layers and seams
{{ACL_SEAMS}}

## Validation and rollback gates
{{VALIDATION}}

## Open questions
{{OPEN_QUESTIONS}}

## Source facts
- Input file: {{INPUT_FILE}}
"""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Structured JSON facts file")
    parser.add_argument(
        "--output",
        required=True,
        help="Output markdown file or directory; directories receive migration-roadmap.md",
    )
    parser.add_argument(
        "--template",
        default=str(TEMPLATE_PATH),
        help="Optional markdown template path",
    )
    return parser.parse_args()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, indent=2)
    return str(value).strip()


def normalize_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        result: list[str] = []
        for item in value:
            text = clean_text(item)
            if text:
                result.append(text)
        return result
    text = clean_text(value)
    return [text] if text else []


def join_bullets(items: Iterable[str]) -> str:
    lines = [f"- {item}" for item in items if item]
    return "\n".join(lines) if lines else "- None provided"


def escape_cell(value: Any) -> str:
    text = clean_text(value).replace("|", "\\|")
    return text.replace("\n", " ") or "—"


def format_table(headers: list[str], rows: list[list[Any]]) -> str:
    if not rows:
        return "- No context candidates were provided."
    header_row = "| " + " | ".join(headers) + " |"
    separator = "| " + " | ".join(["---"] * len(headers)) + " |"
    body = ["| " + " | ".join(escape_cell(cell) for cell in row) + " |" for row in rows]
    return "\n".join([header_row, separator, *body])


def get_title(data: dict[str, Any]) -> str:
    return clean_text(
        data.get("system_name")
        or data.get("system")
        or data.get("title")
        or data.get("name")
        or "Legacy System Migration Roadmap"
    )


def extract_contexts(data: dict[str, Any]) -> list[dict[str, str]]:
    raw_contexts = (
        data.get("contexts")
        or data.get("bounded_contexts")
        or data.get("candidates")
        or []
    )
    contexts: list[dict[str, str]] = []
    for index, item in enumerate(raw_contexts, start=1):
        if isinstance(item, str):
            contexts.append(
                {
                    "name": item,
                    "why": "Named in the structured facts.",
                    "seam": "Not specified.",
                    "acl": "Not specified.",
                    "risk": "Not specified.",
                    "confidence": "unknown",
                }
            )
            continue
        signals = normalize_list(
            item.get("signals") or item.get("reasons") or item.get("evidence")
        )
        contexts.append(
            {
                "name": clean_text(
                    item.get("name") or item.get("context") or f"Context {index}"
                ),
                "why": clean_text(
                    item.get("why")
                    or item.get("rationale")
                    or item.get("summary")
                    or "; ".join(signals)
                    or "Not specified."
                ),
                "seam": clean_text(
                    item.get("seam")
                    or item.get("interface")
                    or item.get("boundary")
                    or "Not specified."
                ),
                "acl": clean_text(
                    item.get("acl")
                    or item.get("translation")
                    or item.get("mapping")
                    or "Not specified."
                ),
                "risk": clean_text(
                    item.get("risk")
                    or item.get("blocker")
                    or item.get("note")
                    or "Not specified."
                ),
                "confidence": clean_text(
                    item.get("confidence") or item.get("priority") or "unknown"
                ),
            }
        )
    return contexts


def derive_phases(
    data: dict[str, Any], contexts: list[dict[str, str]]
) -> list[dict[str, str]]:
    raw_phases = data.get("phases") or data.get("migration_phases") or []
    if raw_phases:
        phases: list[dict[str, str]] = []
        for index, item in enumerate(raw_phases, start=1):
            if isinstance(item, str):
                phases.append(
                    {
                        "name": item,
                        "scope": "Provided directly in the facts.",
                        "exit": "Exit criteria not specified.",
                        "rollback": "Rollback path not specified.",
                    }
                )
                continue
            phases.append(
                {
                    "name": clean_text(
                        item.get("name") or item.get("phase") or f"Phase {index}"
                    ),
                    "scope": clean_text(
                        item.get("scope") or item.get("work") or "Scope not specified."
                    ),
                    "exit": clean_text(
                        item.get("exit")
                        or item.get("exit_criteria")
                        or item.get("done")
                        or "Exit criteria not specified."
                    ),
                    "rollback": clean_text(
                        item.get("rollback")
                        or item.get("revert")
                        or "Rollback path not specified."
                    ),
                }
            )
        return phases

    phases = [
        {
            "name": "Stabilize and instrument",
            "scope": "Add characterization tests, dependency mapping, and observability around the legacy flow.",
            "exit": "The team can measure failures and understand the current request path.",
            "rollback": "No functional change; remove instrumentation if it causes noise.",
        }
    ]

    if contexts:
        first = contexts[0]
        phases.append(
            {
                "name": f"Extract {first['name']}",
                "scope": f"Move the lowest-risk, highest-learning boundary for {first['name']} behind a seam.",
                "exit": "Traffic can be routed through the new seam with validation in place.",
                "rollback": "Route traffic back to the legacy path without data loss.",
            }
        )
        if len(contexts) > 1:
            phases.append(
                {
                    "name": f"Wrap {contexts[0]['name']} and prepare the next boundary",
                    "scope": "Introduce ACL translation, coexistence logging, and any required contract tests.",
                    "exit": "The first seam is stable and the next candidate has a validated contract.",
                    "rollback": "Keep the ACL in place and continue dual routing while investigating issues.",
                }
            )
        for context in contexts[1:]:
            phases.append(
                {
                    "name": f"Extract {context['name']}",
                    "scope": f"Repeat the safe extraction pattern for {context['name']} once the surrounding contract is proven.",
                    "exit": "The boundary is isolated, observable, and reversible.",
                    "rollback": "Pause cutover and keep the legacy integration active.",
                }
            )

    phases.append(
        {
            "name": "Retire the remaining legacy path",
            "scope": "Remove legacy-only dependencies once traffic, validation, and data reconciliation are stable.",
            "exit": "The migration no longer depends on the old implementation for the scoped capability.",
            "rollback": "Keep the old path behind a feature flag until the final cutover is proven.",
        }
    )
    return phases


def format_context_table(contexts: list[dict[str, str]]) -> str:
    rows = []
    for index, context in enumerate(contexts, start=1):
        rows.append(
            [
                index,
                context["name"],
                context["confidence"],
                context["why"],
                context["seam"],
                context["acl"],
                context["risk"],
            ]
        )
    return format_table(
        ["#", "Context", "Confidence", "Why now", "Seam", "ACL", "Risk"], rows
    )


def format_order(contexts: list[dict[str, str]]) -> str:
    if not contexts:
        return "- No bounded-context candidates were provided."
    lines = []
    for index, context in enumerate(contexts, start=1):
        lines.append(
            f"{index}. **{context['name']}** — confidence: {context['confidence']}; seam: {context['seam']}"
        )
    return "\n".join(lines)


def format_phases(phases: list[dict[str, str]]) -> str:
    blocks = []
    for index, phase in enumerate(phases, start=1):
        blocks.append(
            "\n".join(
                [
                    f"### Phase {index}: {phase['name']}",
                    f"- Scope: {phase['scope']}",
                    f"- Exit criteria: {phase['exit']}",
                    f"- Rollback: {phase['rollback']}",
                ]
            )
        )
    return "\n\n".join(blocks)


def format_acl(contexts: list[dict[str, str]]) -> str:
    if not contexts:
        return "- No ACL details were provided in the facts."
    lines = []
    for context in contexts:
        lines.append(
            f"- **{context['name']}** — seam: {context['seam']}; ACL: {context['acl']}; risk: {context['risk']}"
        )
    return "\n".join(lines)


def format_validation(data: dict[str, Any]) -> str:
    validation = normalize_list(
        data.get("validation") or data.get("gates") or data.get("checks")
    )
    if not validation:
        validation = [
            "Characterization tests around the touched flow.",
            "Contract or consumer-driven tests at the seam.",
            "Shadow reads, dual writes, or staged cutover checks where appropriate.",
            "Metrics and logs that make failure modes visible before production exposure.",
        ]
    return join_bullets(validation)


def format_open_questions(data: dict[str, Any], contexts: list[dict[str, str]]) -> str:
    questions = normalize_list(data.get("open_questions") or data.get("questions"))
    if not questions:
        questions = [
            "Which flow has the smallest write surface and lowest rollback cost?",
            "Which integration can tolerate delayed consistency or temporary duplication?",
            "What data reconciliation or backfill step is required before final cutover?",
        ]
        if contexts:
            questions.append(
                f"Which team owns the {contexts[0]['name']} seam during coexistence?"
            )
    return join_bullets(questions)


def load_template(path: Path) -> str:
    if path.exists():
        return path.read_text(encoding="utf-8")
    return DEFAULT_TEMPLATE


def render(template: str, values: dict[str, str]) -> str:
    output = template
    for key, value in values.items():
        output = output.replace(f"{{{{{key}}}}}", value)
    return output


def resolve_output_path(raw_output: str) -> Path:
    path = Path(raw_output)
    if path.suffix.lower() == ".md":
        return path
    return path / DEFAULT_OUTPUT_NAME


def main() -> int:
    args = parse_args()
    input_path = Path(args.input)
    facts = load_json(input_path)
    contexts = extract_contexts(facts)
    phases = derive_phases(facts, contexts)

    template = load_template(Path(args.template))
    title = get_title(facts)
    summary = clean_text(
        facts.get("summary")
        or facts.get("overview")
        or "A deterministic phased migration roadmap derived from the provided facts."
    )
    assumptions = normalize_list(
        facts.get("assumptions") or facts.get("constraints") or facts.get("unknowns")
    )
    if not assumptions:
        assumptions = [
            "No assumptions were provided, so the roadmap should be reviewed against the source facts."
        ]

    rendered = render(
        template,
        {
            "TITLE": title,
            "SUMMARY": clean_text(summary),
            "ASSUMPTIONS": join_bullets(assumptions),
            "CONTEXT_TABLE": format_context_table(contexts),
            "EXTRACTION_ORDER": format_order(contexts),
            "PHASES": format_phases(phases),
            "ACL_SEAMS": format_acl(contexts),
            "VALIDATION": format_validation(facts),
            "OPEN_QUESTIONS": format_open_questions(facts, contexts),
            "INPUT_FILE": str(input_path),
        },
    )

    output_path = resolve_output_path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(rendered, encoding="utf-8")
    print(str(output_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
