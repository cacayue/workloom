---
name: architecture::ddd-context-mapper
description: Analyze a business domain or codebase to propose bounded contexts, aggregates, upstream/downstream relationships, and a first-pass context map. Use this when users ask how to split a monolith, discover service boundaries, clarify ubiquitous language, or map domains before DDD or microservice design.
---

# DDD Context Mapper

## Purpose

Turn messy business language, code structure, and transaction flows into a reviewable bounded-context proposal.

## When to Use

- User asks how to break a domain into services or modules
- User wants a first-pass context map before detailed design
- A legacy codebase has unclear business boundaries or overloaded terminology

## Do Not Use When

- The primary goal is migration sequencing, seam selection, or Strangler Fig rollout planning; use `architecture::legacy-system-migration-planner` instead.
- The context boundaries are already agreed and the next question is aggregate shape inside one context; use `architecture::aggregate-design-assistant` instead.

## Inputs

- Repository paths, domain documents, or a business-process description
- Optional: integration list, ownership map, org/team structure, event flow

## Outputs

- Candidate bounded contexts with rationale
- Aggregate candidates and context-map relationships
- Ubiquitous-language glossary, ambiguity list, and validation questions

## Workflow

1. Extract dominant nouns, verbs, actors, and transaction boundaries.
2. Group concepts by cohesion, change frequency, and ownership signals.
3. Identify upstream/downstream relationships, shared kernels, and ACL needs.
4. Produce a context map with explicit confidence levels and unresolved overlaps.

## Guardrails

- Do not invent business truths that are not evidenced by code or user input.
- Mark uncertain boundaries as hypotheses, not facts.
- Prefer reviewable slices over premature microservice recommendations.

## Bundled References

- Read `references/context-map-playbook.md` when you need deeper boundary heuristics, relationship vocabulary, or a review-ready output structure.

## Bundled Scripts

- Use `scripts/analyze-dependencies.py` to scan `.cs` / `.csproj` structure into dependency evidence.
- Use `scripts/term-clustering.py` to extract identifier vocabulary and top domain terms by module.
- Use `scripts/transaction-scanner.py` to detect transaction-boundary signals such as `SaveChanges`, `TransactionScope`, and unit-of-work patterns.
- Use `scripts/generate-context-map.py` to merge those outputs into a reviewable Markdown context-map draft.

## Follow-ups

- Pair with `architecture::aggregate-design-assistant` for per-context aggregate design.
- Pair with `architecture::legacy-system-migration-planner` when the current system is a monolith.
