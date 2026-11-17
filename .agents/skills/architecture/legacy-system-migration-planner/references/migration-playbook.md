# Migration Playbook

## Read this when

- You need concrete heuristics for sequencing a migration or turning structured facts into roadmap sections.

## Core principles

- Model the system by bounded context and business capability, not by folder structure or database tables.
- Keep decisions reversible. If a phase cannot be rolled back, it is too broad.
- Treat unknowns as risk items. Explicit assumptions are better than hidden guesses.

## Context discovery signals

- Repeated terminology across screens, services, and teams points to a context boundary.
- Different change cadences or owners often indicate different bounded contexts.
- Shared database tables are a warning sign, not a boundary definition.

## Strangler sequencing heuristics

- Extract low-coupling, high-learning contexts first.
- Defer core transactional flows until observability and contracts improve.
- Prefer seams at API, facade, queue, or integration boundaries over database-first slicing.
- Favor a thin slice that teaches the most about the legacy system and its failure modes.

## Anticorruption layer guidance

- Keep the new model clean even if the old model is awkward.
- Translate terminology explicitly instead of passing legacy enums, status codes, or table names through unchanged.
- Log divergence and fallback paths during coexistence so operators can see where the two models differ.
- Use ACLs to decouple shape, meaning, and policy.

## Reversible phase template

- Scope selected
- Seam introduced
- Contract added
- Validation gate added
- Rollback path documented
- Operational readiness checks completed

## Validation gates

- Characterization tests around the legacy flow touched by the phase.
- Contract or consumer-driven tests for the seam.
- Shadow reads, dual writes, or staged cutover checks where appropriate.
- Metrics and logs that make failure modes visible before production exposure.

## Anti-patterns

- Database-first slicing that creates a new service but keeps the same coupling shape.
- Replacing everything before proving one seam.
- Hidden assumptions about data quality, ownership, or traffic shape.
- Phases that cannot be rolled back without a manual rescue plan.
