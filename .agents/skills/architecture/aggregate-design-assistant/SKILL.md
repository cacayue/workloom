---
name: architecture::aggregate-design-assistant
description: Recommend aggregate boundaries, invariants, consistency rules, and C# aggregate skeletons from business rules and transaction flows. Use this whenever users ask what belongs inside an aggregate, how to choose the aggregate root, whether payment or inventory should be separate, how to keep invariants atomic, or how to model entities and value objects safely in DDD/.NET systems.
---

# Aggregate Design Assistant

## Purpose

Help teams choose aggregate boundaries that protect invariants without creating oversized transactional clusters.

This skill turns DDD guidance into a practical design review. It is especially useful when teams know the business rules but are still unsure where the transactional boundary should stop.

## When to Use

- User is designing a new DDD model or revisiting a weak one
- Aggregate roots feel too large, too chatty, or too coupled
- Team needs a concrete C# starting point for entities and value objects
- A design keeps trying to update order, payment, and inventory in one transaction
- The team is debating strong consistency vs eventual consistency inside a microservice

## Do Not Use When

- The real problem is still discovering bounded contexts or service boundaries; use `architecture::ddd-context-mapper` first.
- The question is only whether one concept should become a value object or an entity; use `architecture::value-object-entity-converter` instead.

## Core Ideas to Preserve

- The aggregate is the boundary of transactional consistency, not a data grouping convenience.
- One aggregate should protect a small set of invariants that truly must hold atomically.
- Data that only needs identity-based reference should usually stay outside the boundary.
- If a use case needs multiple aggregates to change together, surface an eventual consistency design instead of hiding it.

## Inputs

- Business rules, transaction requirements, and consistency expectations
- Existing entity classes, DTOs, or event flows when available
- Command flow examples such as create, confirm, reserve, settle, cancel, or expire
- Known concurrency risks such as high write contention or timeout-driven updates

## Outputs

- Aggregate candidates with invariant lists
- Recommended root/entity/value-object split
- C# skeleton suggestions and trade-off notes
- Explicit strong-consistency vs eventual-consistency reasoning

## Report Structure

Use this shape unless the user asks for something else:

1. **Candidate aggregate root**
2. **Atomic invariants**
3. **What stays inside the boundary**
4. **What stays outside by identity or event**
5. **Consistency model**
6. **Hotspot / contention risks**
7. **Recommended C# shape**
8. **Open questions / assumptions**

## Workflow

1. List commands, events, and business rules that touch the candidate model.
2. Identify which rules must be enforced atomically and which can tolerate delay or reconciliation.
3. Separate data that changes together from data that is only queried together or only referenced by identity.
4. Propose aggregate roots, child entities, and value objects.
5. Stress-test the boundary against contention, lifecycle complexity, and cross-aggregate workflow needs.
6. Explain the trade-off between consistency, contention, model clarity, and operational complexity.
7. When helpful, draft a small C# aggregate root skeleton with explicit behavior methods instead of an anemic data bag.

## Decision Heuristics

- If a rule sounds like “must never happen” or “must always hold immediately,” it is a candidate invariant.
- If two concepts merely need to reference each other, prefer identity references over nesting them into one aggregate.
- If the boundary keeps expanding because a screen wants all data together, that is a UI smell, not a domain rule.
- If write contention would become severe, consider splitting the model and coordinating with events.
- If payment, inventory, fulfillment, or notification move at different lifecycles, challenge the instinct to keep them together.

## Guardrails

- Do not split aggregates without a clear consistency story.
- Do not keep unrelated workflows in one aggregate just because they share a table.
- Surface uncertainty around cross-aggregate transactions explicitly.
- Do not pretend reporting convenience justifies a larger transactional boundary.
- Do not recommend distributed transactions as the default escape hatch.

## Bundled References

- Read `references/aggregate-boundary-playbook.md` when you need invariant heuristics, transactional trade-offs, or a skeleton output checklist.

## Bundled Scripts

- Use `scripts/generate-aggregate-review.py` to generate a deterministic Markdown review and optional C# starter skeleton once the aggregate candidate is known.
- Treat the script as a **scaffold generator**, not an automatic domain analyzer. It formats already-identified invariants, boundary decisions, and supporting types into a repeatable artifact.

## Follow-ups

- Use after `architecture::ddd-context-mapper` to go one level deeper.
- Pair with `architecture::value-object-entity-converter` to clean up primitive obsession.
