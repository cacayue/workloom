# Concept Extraction Playbook

## Read this when

- You need help turning code smells into named domain abstractions.
- You need a safe order for extracting missing concepts from production code.

## Smell to abstraction mapping

- Repeated `switch` by type/status -> Strategy or policy object
- Primitive obsession -> Value object
- Data clumps -> Parameter object or explicit domain record
- Scattered boolean flags -> State or specification concept
- Duplicated validation in many layers -> Domain policy, specification, or guard object
- Magic strings or numbers in workflows -> Named enum-like value object or policy vocabulary

## Golden principles distilled from the source guidance

- If an `if/else` is describing a business idea, give that idea a name.
- Prefer explicit concepts over hidden branching.
- Refactor in small steps; do not wait for a giant rewrite window.
- Use tests as the safety net before moving behavior.

## Evidence patterns

- Same branch logic across modules
- Same magic strings/numbers in business decisions
- Validation duplicated in controller, service, and persistence layers
- Same parameter cluster passed through several methods
- Same change request repeatedly touching unrelated files because the rule has no home

## Safe extraction order

1. Add characterization tests.
2. Name the hidden concept.
3. Extract one seam.
4. Move callers incrementally.
5. Collapse duplicate logic into the new abstraction.
6. Remove leftover magic values once behavior is protected.

## Quick selection guide

- Choose **Value Object** when the concept is data with rules and no identity.
- Choose **Specification** when the concept answers “is this allowed?” repeatedly.
- Choose **Strategy / Policy** when several rule variants exist.
- Choose **State** when behavior changes by lifecycle stage.
- Choose **Parameter Object** when many primitives only make sense together.

## Anti-patterns

- Extracting a huge framework-heavy class before proving the concept exists
- Renaming things without moving the actual rule boundary
- Introducing inheritance where a small policy object would do
