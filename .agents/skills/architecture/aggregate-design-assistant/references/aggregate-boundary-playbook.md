# Aggregate Boundary Playbook

## Read this when

- You need stronger reasoning for what belongs inside one aggregate.
- You need to explain why a boundary should stay small even when the table or UI is broad.

## Invariant heuristics

- Put rules that must hold atomically in the same aggregate.
- Reference external concepts by identity unless immediate consistency is required.
- Watch for aggregates that grow because of UI convenience instead of domain need.
- Treat aggregate design as a consistency decision before it becomes a class diagram decision.
- If one command would need to lock too many concepts at once, the boundary is probably too large.

## Golden principles distilled from the source guidance

- A microservice boundary comes from bounded context; an aggregate boundary comes from invariants.
- Order, inventory, payment, and fulfillment often collaborate, but they should not automatically share one transaction.
- Prefer explicit eventual consistency over hidden cross-aggregate coupling.
- Use value objects for concepts without identity and keep them immutable when possible.

## Trade-off checklist

- What must be strongly consistent?
- What can become eventual consistency plus reconciliation?
- Which commands will contend on the same root under load?
- Which concepts change on different lifecycles even if they are read together?
- Which failures require retry or compensation instead of rollback?

## Boundary review questions

1. What invariant fails if this concept is moved outside the aggregate?
2. What contention appears if this concept stays inside?
3. Is the relationship behavioral or just referential?
4. Does the design stay valid when multiple users or workers update it concurrently?
5. Is a domain event a better integration point than an internal child entity?

## Suggested output template

```text
Aggregate Root:
Atomic invariants:
Inside boundary:
Outside boundary by ID/event:
Consistency model:
Concurrency risks:
Starter C# members:
```

## Suggested output shape

- Root name
- Invariants enforced
- Child entities/value objects
- External references by ID
- Risks if the boundary is too large or too small

## Common anti-patterns

- “One aggregate per table”
- “One aggregate per screen”
- “Keep it together because joins are easier”
- “Use one transaction across order and inventory because it feels safer”
