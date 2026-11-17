#!/usr/bin/env python3
"""Generate a deterministic value-object-versus-entity review and optional C# skeleton."""

from __future__ import annotations

import argparse
from pathlib import Path


YES_NO = ["yes", "no"]
USAGE_CHOICES = ["general", "identifier-wrapper"]


def pascal_case(value: str) -> str:
    tokens = [
        token for token in value.replace("-", " ").replace("_", " ").split() if token
    ]
    return "".join(token[:1].upper() + token[1:] for token in tokens) or value


def choose_model(
    args: argparse.Namespace,
) -> tuple[str, list[str], list[str], list[str]]:
    reasons: list[str] = []
    migration_steps: list[str] = []
    compatibility: list[str] = []

    is_identifier_wrapper = args.usage == "identifier-wrapper"
    needs_identity = args.needs_identity == "yes"
    equality_by_attributes = args.equality_by_attributes == "yes"
    mutable_lifecycle = args.mutable_lifecycle == "yes"
    shared_by_copy = args.shared_by_copy == "yes"

    if needs_identity or mutable_lifecycle:
        decision = "Entity"
        reasons.append(
            "Identity persists even when attributes change, which is the core signal for entity semantics."
        )
        if mutable_lifecycle:
            reasons.append(
                "Lifecycle transitions imply behavior over time rather than pure value replacement."
            )
        migration_steps.extend(
            [
                "Introduce an explicit identity field and protect it with characterization tests.",
                "Move lifecycle rules and invariants into methods on the new entity type.",
                "Update persistence mappings and repository contracts to use the explicit entity model.",
                "Migrate callers incrementally from raw primitives or DTO-shaped logic to entity behavior.",
            ]
        )
    elif is_identifier_wrapper or (equality_by_attributes and not mutable_lifecycle):
        if is_identifier_wrapper:
            decision = "Value Object (identifier wrapper)"
            reasons.append(
                "Identifier wrappers preserve value semantics while preventing primitive mix-ups across boundaries."
            )
        else:
            decision = "Value Object"
            reasons.append(
                "Meaning is fully described by attributes, so equality by value is the natural fit."
            )
        if shared_by_copy:
            reasons.append(
                "Copying the concept should preserve meaning exactly, which favors immutable value modeling."
            )
        migration_steps.extend(
            [
                "Introduce the new type beside the existing primitive usage.",
                "Add adapters, JSON converters, or ORM value converters where compatibility still matters.",
                "Move validation and formatting logic into the new type.",
                "Replace primitive call sites incrementally and delete raw usage once tests pass.",
            ]
        )
    else:
        decision = "Value Object"
        reasons.append(
            "The concept does not show strong identity or lifecycle needs, so a value object is the lighter fit."
        )
        reasons.append(
            "Favor the smaller abstraction unless business continuity requirements prove otherwise."
        )
        migration_steps.extend(
            [
                "Protect current behavior with tests before introducing the new type.",
                "Add the value object with explicit invariants and formatting rules.",
                "Migrate one boundary at a time: domain first, then persistence and API edges.",
                "Delete leftover primitive helpers after the type is adopted broadly.",
            ]
        )

    compatibility.extend(
        args.persistence_note
        or [
            "Review ORM and serialization mapping before replacing public primitive fields."
        ]
    )
    compatibility.extend(
        args.api_note
        or [
            "Check whether external contracts still require primitive DTO fields during the transition."
        ]
    )
    return decision, reasons, compatibility, migration_steps


def build_markdown(args: argparse.Namespace) -> str:
    decision, reasons, compatibility, migration_steps = choose_model(args)
    validations = args.validation_rule or ["TODO: Add invariant or validation rule."]

    lines = [
        f"# Modeling Decision: {args.concept_name}",
        "",
        "## Decision Summary",
        f"- **Concept**: {args.concept_name}",
        f"- **Primitive today**: {args.primitive_type}",
        f"- **Usage mode**: {args.usage}",
        f"- **Recommendation**: {decision}",
        "",
        "## Why This Fits",
    ]
    lines.extend(f"- {reason}" for reason in reasons)
    lines.extend(["", "## Validation and Invariants"])
    lines.extend(f"- {validation}" for validation in validations)
    lines.extend(["", "## Compatibility Notes"])
    lines.extend(f"- {note}" for note in compatibility)
    lines.extend(["", "## Migration Sequence"])
    lines.extend(
        f"{index}. {step}" for index, step in enumerate(migration_steps, start=1)
    )
    lines.extend(
        [
            "",
            "## Review Questions",
            "- Does the concept need continuity when attributes change?",
            "- Would copying this concept preserve meaning exactly?",
            "- Which callers, serializers, or mappings will break first if the primitive disappears?",
            "",
        ]
    )
    return "\n".join(lines)


def build_csharp(args: argparse.Namespace) -> str:
    decision, _, _, _ = choose_model(args)
    concept_name = pascal_case(args.concept_name)
    namespace = args.namespace

    if decision == "Entity":
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                "using System;",
                "",
                f"public sealed class {concept_name}",
                "{",
                f"    public {args.identifier_type} Id {{ get; private set; }}",
                "",
                f"    private {concept_name}({args.identifier_type} id)",
                "    {",
                "        Id = id;",
                "    }",
                "",
                f"    public static {concept_name} Create({args.identifier_type} id)",
                "    {",
                f"        return new {concept_name}(id);",
                "    }",
                "",
                "    // TODO: Add lifecycle behavior and invariant-protecting methods.",
                "}",
                "",
            ]
        )

    if args.usage == "identifier-wrapper" and args.primitive_type in {
        "Guid",
        "int",
        "long",
    }:
        return "\n".join(
            [
                f"namespace {namespace};",
                "",
                f"public readonly record struct {concept_name}({args.primitive_type} Value)",
                "{",
                "    // TODO: Add parsing or guard methods if the identifier has boundary rules.",
                "}",
                "",
            ]
        )

    return "\n".join(
        [
            f"namespace {namespace};",
            "",
            f"public sealed record {concept_name}({args.primitive_type} Value)",
            "{",
            "    // TODO: Add validation, formatting, and factory methods that prevent invalid states.",
            "}",
            "",
        ]
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate a deterministic value-object/entity review and optional C# starter."
    )
    parser.add_argument("--concept-name", required=True, help="Concept being modeled.")
    parser.add_argument(
        "--primitive-type",
        default="string",
        help="Underlying primitive or legacy representation.",
    )
    parser.add_argument(
        "--usage",
        default="general",
        choices=USAGE_CHOICES,
        help="General domain concept or identifier wrapper scenario.",
    )
    parser.add_argument(
        "--needs-identity",
        required=True,
        choices=YES_NO,
        help="Whether identity persists when attributes change.",
    )
    parser.add_argument(
        "--equality-by-attributes",
        required=True,
        choices=YES_NO,
        help="Whether equality is defined completely by attributes.",
    )
    parser.add_argument(
        "--mutable-lifecycle",
        default="no",
        choices=YES_NO,
        help="Whether the concept has a mutable lifecycle over time.",
    )
    parser.add_argument(
        "--shared-by-copy",
        default="yes",
        choices=YES_NO,
        help="Whether copying preserves the meaning of the concept.",
    )
    parser.add_argument(
        "--validation-rule", action="append", help="Invariant or validation rule."
    )
    parser.add_argument(
        "--persistence-note",
        action="append",
        help="Persistence or ORM compatibility note.",
    )
    parser.add_argument(
        "--api-note", action="append", help="API or serialization compatibility note."
    )
    parser.add_argument(
        "--identifier-type",
        default="Guid",
        help="Identity type used when the recommendation is an entity.",
    )
    parser.add_argument(
        "--namespace",
        default="DomainModel",
        help="Namespace for the optional C# output.",
    )
    parser.add_argument("--output", required=True, help="Markdown output path.")
    parser.add_argument(
        "--csharp-output", help="Optional path for the generated C# starter type."
    )
    args = parser.parse_args()

    markdown_output = Path(args.output)
    markdown_output.parent.mkdir(parents=True, exist_ok=True)
    markdown_output.write_text(build_markdown(args), encoding="utf-8")

    if args.csharp_output:
        csharp_output = Path(args.csharp_output)
        csharp_output.parent.mkdir(parents=True, exist_ok=True)
        csharp_output.write_text(build_csharp(args), encoding="utf-8")


if __name__ == "__main__":
    main()
