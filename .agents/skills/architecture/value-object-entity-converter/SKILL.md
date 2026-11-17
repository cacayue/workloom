---
name: architecture::value-object-entity-converter
description: Detect primitive obsession and ambiguous model boundaries, then recommend whether a concept should become a value object or an entity, including migration steps and C# design sketches. Use this whenever users ask how to model money, addresses, email, percentages, identifiers, statuses, measurements, wrappers around `Guid` or `string`, or other domain concepts cleanly in DDD/.NET systems.
---

# Value Object Entity Converter

## Purpose

Help teams decide when a domain concept deserves identity, equality by value, or stronger invariants than raw primitives can provide.

This skill turns the “make implicit concepts explicit” and “prefer immutable value modeling when identity is absent” principles into a practical modeling review. It is especially useful when a codebase is full of strings, decimals, or GUIDs that clearly represent real business concepts but still have no dedicated type.

## When to Use

- Repeated primitive fields represent a real domain concept
- Equality and validation rules are duplicated across the codebase
- A model feels anemic because important types are only strings, ints, or decimals
- The team is unsure whether an identifier wrapper is worth the ceremony
- A concept has behavior and lifecycle, but the model still treats it like plain data

## Do Not Use When

- The question is how to choose aggregate roots or transactional consistency boundaries; use `architecture::aggregate-design-assistant` instead.
- The team has not yet clarified context boundaries or service ownership; use `architecture::ddd-context-mapper` first.

## Core Ideas to Preserve

- If identity persists while attributes change, lean entity.
- If equality is fully determined by attributes and immutability strengthens invariants, lean value object.
- Prefer value modeling that removes duplication, ambiguity, and invalid states; do not wrap primitives just for fashion.
- In C# and .NET, `record` or `readonly record struct` often fit value objects well because they make equality and immutability explicit.
- Migrate in small steps: introduce the richer type beside the primitive, adapt callers, then remove primitive usage once tests pass.

## Inputs

- Existing model classes, DTOs, database fields, and usage examples
- Optional: persistence constraints and serialization requirements
- Optional: validation rules, lifecycle notes, and equality expectations

## Outputs

- Candidate value objects and entities with justification
- Equality, validation, and immutability recommendations
- Migration steps for refactoring usages safely
- Optional C# starter skeleton for the chosen shape

## Report Structure

Use this shape unless the user asks for something else:

1. **Concept under review**
2. **Value object vs entity decision**
3. **Why identity, equality, and mutability point that way**
4. **Validation and invariant notes**
5. **Persistence / serialization compatibility**
6. **Incremental migration sequence**
7. **Recommended C# shape**
8. **Open risks / assumptions**

## Workflow

1. Find repeated primitives and unstable modeling decisions.
2. Decide whether the concept needs identity or value-based equality.
3. Propose constructors, validation rules, and persistence mapping considerations.
4. Outline a staged migration path from primitive fields to richer types.

## Decision Heuristics

- If the concept survives attribute changes and needs continuity, audit history, or lifecycle transitions, it probably wants entity semantics.
- If copying the concept should preserve meaning exactly, value-object modeling is usually a better fit.
- If a wrapper only renames a primitive but adds no safety, rule, or clarity, challenge the ceremony.
- If invalid combinations are currently guarded by scattered checks, a value object may be the lightest place to concentrate those invariants.
- If identifiers are mixed up across aggregates or services, thin domain identifier types can add real safety even with minimal behavior.

## Guardrails

- Respect existing persistence, serialization, and API compatibility constraints.
- Do not create new types that add ceremony without stronger domain guarantees.
- Keep migration steps incremental and testable.
- Do not recommend mutable value objects.
- Call out compatibility costs when public contracts still depend on primitives.

## Bundled References

- Read `references/modeling-decision-playbook.md` when you need identity-vs-value heuristics, migration sequencing, or compatibility checklists.

## Bundled Scripts

- Use `scripts/generate-modeling-decision.py` to turn normalized modeling signals into a deterministic Markdown review and optional C# starter type.
- Treat the script as a **decision formatter and scaffold generator** after the concept, equality expectations, and lifecycle clues are known. It does not replace code reading, domain language review, or aggregate analysis.

## Follow-ups

- Pair with `architecture::aggregate-design-assistant` to place the new type correctly.
- Pair with `architecture::safe-refactoring-executor` to roll the change through usages.
