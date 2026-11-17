#!/usr/bin/env python3
"""Generate a first-pass Markdown context map from dependency, term, and transaction evidence."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path


def load_json(path: str | None) -> dict:
    if not path:
        return {}
    return json.loads(Path(path).read_text(encoding="utf-8"))


def confidence_label(score: int) -> str:
    if score >= 5:
        return "High"
    if score >= 3:
        return "Medium"
    return "Low"


def relationship_type(dep_count: int, shared_terms: int) -> str:
    if dep_count == 0:
        return "Candidate: Separate Ways"
    if shared_terms >= 3:
        return "Candidate: Shared Kernel"
    if dep_count >= 3:
        return "Candidate: Customer-Supplier"
    return "Candidate: Open Host Service"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a Markdown context map from analysis artifacts."
    )
    parser.add_argument("--dependencies", help="JSON from analyze-dependencies.py")
    parser.add_argument("--terms", help="JSON from term-clustering.py")
    parser.add_argument("--transactions", help="JSON from transaction-scanner.py")
    parser.add_argument(
        "--system-name", default="System", help="Display name for the report."
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    args = parser.parse_args()

    deps = load_json(args.dependencies)
    terms = load_json(args.terms)
    transactions = load_json(args.transactions)

    contexts: dict[str, dict] = defaultdict(
        lambda: {
            "terms": [],
            "files": 0,
            "transactions": 0,
            "outgoing": [],
        }
    )

    for module in deps.get("modules", []):
        contexts[module["name"]]["files"] = module.get("file_count", 0)
    for module in terms.get("modules", []):
        contexts[module["name"]]["terms"] = [
            item["term"] for item in module.get("top_terms", [])[:6]
        ]
    for summary in transactions.get("module_summary", []):
        contexts[summary["module"]]["transactions"] = sum(
            summary.get("pattern_counts", {}).values()
        )
    for edge in deps.get("dependency_edges", []):
        contexts[edge["source"]]["outgoing"].append(edge)

    names = sorted(contexts)
    relationship_rows = []
    for source in names:
        source_terms = set(contexts[source]["terms"])
        for edge in contexts[source]["outgoing"]:
            target = edge["target"]
            shared = (
                len(source_terms & set(contexts[target]["terms"]))
                if target in contexts
                else 0
            )
            relationship_rows.append(
                {
                    "source": source,
                    "target": target,
                    "relationship": relationship_type(edge["count"], shared),
                    "justification": f"Heuristic draft only: dependency_count={edge['count']}, shared_terms={shared}",
                }
            )

    lines = [
        f"# Context Map for {args.system_name}",
        "",
        "## Summary",
        f"- Total candidate contexts: {len(names)}",
        f"- Evidence inputs: dependencies={'yes' if deps else 'no'}, terms={'yes' if terms else 'no'}, transactions={'yes' if transactions else 'no'}",
        "",
        "## Bounded Contexts",
    ]

    for index, name in enumerate(names, start=1):
        context = contexts[name]
        score = (
            (1 if context["files"] else 0)
            + (2 if context["terms"] else 0)
            + (2 if context["transactions"] else 0)
        )
        lines.extend(
            [
                f"### {index}. {name}",
                f"- **Description**: Candidate context derived from module `{name}`.",
                f"- **Key Terms**: {', '.join(context['terms']) if context['terms'] else 'None captured'}",
                f"- **Evidence**: files={context['files']}, transaction_signals={context['transactions']}, outgoing_dependencies={len(context['outgoing'])}",
                f"- **Confidence**: {confidence_label(score)}",
                "",
            ]
        )

    lines.extend(
        [
            "## Relationship Map",
            "| Source Context | Target Context | Candidate Relationship Type | Justification |",
            "|---|---|---|---|",
        ]
    )
    if relationship_rows:
        for row in relationship_rows:
            lines.append(
                f"| {row['source']} | {row['target']} | {row['relationship']} | {row['justification']} |"
            )
    else:
        lines.append(
            "| n/a | n/a | Candidate: Separate Ways | No explicit cross-context dependencies were detected. |"
        )

    lines.extend(
        [
            "",
            "## Validation Questions",
            "- Which of these candidate contexts share the same business experts and release cadence?",
            "- Which cross-context dependencies represent real domain coupling versus shared infrastructure?",
            "- Which transaction boundaries must remain strongly consistent?",
        ]
    )

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
