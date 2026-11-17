# Context Map Playbook

## Read this when

- The core `SKILL.md` is not enough to justify a boundary split.
- You need a consistent report shape for review with domain experts.

## Boundary heuristics

- Group concepts by business capability, ownership, and change cadence.
- Prefer boundaries where terminology, invariants, and release cadence align.
- Flag overlaps when two candidate contexts mutate the same concepts in one transaction.

## Relationship vocabulary

- Use `upstream/downstream` when one context sets terms another must follow.
- Use `anticorruption layer` when a cleaner model must shield itself from a legacy or external model.
- Use `shared kernel` sparingly and only with explicit coordination cost.

## Review-ready output

- Candidate contexts with confidence level
- Shared terms and conflicting terms
- Integration edges and likely contracts
- Open questions that require business validation
