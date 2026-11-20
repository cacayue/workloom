---
name: architecture::implicit-concept-extractor
description: Detect implicit domain concepts hiding inside conditionals, switches, primitive fields, duplicated validation, and scattered rule logic, then suggest named abstractions and staged refactoring steps. Use this whenever users suspect primitive obsession, repeated branching, magic values, missing domain language, or business rules that exist in code but not in the model.
---

# Implicit Concept Extractor

## Purpose

Expose business concepts that exist in behavior but have not yet been modeled explicitly.

This skill helps turn “the code works, but the model feels muddy” into a concrete extraction plan backed by code evidence.

## When to Use

- Long `if/else` or `switch` chains encode business policy
- The same flags, strings, or numbers appear across many modules
- A team says “the code works, but the domain language is missing”
- Validation is duplicated across controllers, services, handlers, and persistence layers
- Method signatures are bloated because one hidden concept is passed around as loose primitives

## Do Not Use When

- The main question is high-level domain vocabulary or ADR decisions; use `mattpocock::domain-modeling`.
- The primary task is applying the refactor automatically; use `architecture::safe-refactoring-executor` after the concept is clear.

## Inputs

- Source files, code snippets, or descriptions of recurring business rules
- Optional: refactoring goals or target design patterns
- Optional: failing change scenarios, duplicated tests, or bug history that reveal unstable rule boundaries

## Outputs

- Smell inventory with evidence paths
- Candidate concepts to extract
- Recommended refactorings such as Strategy, Specification, Value Object, or Parameter Object
- A smallest-safe extraction sequence that preserves behavior

## Report Structure

Use this shape unless the user asks for a different format:

1. **Evidence inventory**
2. **Likely hidden concept**
3. **Why it is currently implicit**
4. **Best-fit abstraction**
5. **Small-step refactor plan**
6. **Expected benefits for readability, testing, and change isolation**

## Workflow

1. Locate repeated decision logic, data clumps, and primitive obsession.
2. Infer the hidden concept or rule boundary behind the repetition.
3. Choose the lightest abstraction that makes the rule explicit: value object, policy, strategy, specification, state, parameter object, or domain service.
4. Recommend a named abstraction and a smallest-safe refactoring path.
5. Explain why the new concept improves readability, testability, and change isolation.

## Decision Heuristics

- If a branch encodes a business role, lifecycle, or rule family, it is probably a missing concept.
- If multiple primitive fields always travel together, they may want a value object or parameter object.
- If the same rule is repeated in different layers, the model is leaking and needs a single named home.
- If booleans accumulate to describe behavior, a state or policy concept may be hidden.
- If a change request repeatedly touches the same cluster of conditionals, extract the concept before adding more branches.

## Guardrails

- Do not propose broad rewrites without a staged path.
- Base every concept on code evidence, not naming preference alone.
- Prefer smaller extractions that preserve behavior and existing tests.
- Do not force a pattern where a well-named method or value object is enough.
- Keep the ubiquitous language aligned with business meaning, not framework jargon.

## Bundled References

- Read `references/concept-extraction-playbook.md` when you need smell-to-abstraction mappings, evidence patterns, or staged extraction prompts.

## Bundled Scripts

- Use `scripts/generate-extraction-plan.py` to turn a chosen smell type and concept name into a deterministic staged extraction plan.
- Treat the script as a **plan formatter** after the smell has been identified from evidence. It does not automatically discover the hidden concept by itself.

## Follow-ups

- Pair with `architecture::safe-refactoring-executor` for staged implementation.
- Pair with `workloom-test` or `mattpocock::tdd` to add characterization tests before moving risky logic.
