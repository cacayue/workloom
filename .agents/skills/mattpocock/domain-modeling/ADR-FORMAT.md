# Decision Record Integration

Read [Project Adapter](../PROJECT_ADAPTER.md) before recording a decision. This project stores long-lived architecture decisions in `.agents/notes/decisions/` and Initiative-scoped decisions in `.gos/rd/initiatives/<initiative-id>/decisions.jsonl`.

## Placement

- Use the Initiative record when the decision governs a current RD stage, its scope, evidence, or recovery path.
- Use `.agents/notes/decisions/` when the decision is long-lived, project-wide, and needs durable human-readable context.
- Follow `.agents/notes/README.md` for topic placement, approval references and precise amendments; retain historical decisions in `docs/02-decisions/`.
- Route documentation changes through `docs2/AGENTS.md` and the Handbook map before editing.

## Record shape

Start with a short title, the context, the selected approach, and the reason it was selected. Add status, considered options, and consequences when they materially improve future understanding.

## When to offer a Decision

All three of these must be true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will look at the code and wonder "why on earth did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

These criteria preserve attention for choices that future contributors need to understand.

### What qualifies

- **Architectural shape.** "We're using a monorepo." "The write model is event-sourced, the read model is projected into Postgres."
- **Integration patterns between contexts.** "Ordering and Billing communicate via domain events, not synchronous HTTP."
- **Technology choices that carry lock-in.** Database, message bus, auth provider, deployment target. Not every library: just the ones that would take a quarter to swap out.
- **Boundary and scope decisions.** "Customer data is owned by the Customer context; other contexts reference it by ID only." The explicit no-s are as valuable as the yes-s.
- **Deliberate deviations from the obvious path.** "We're using manual SQL instead of an ORM because X." Anything where a reasonable reader would assume the opposite. These stop the next engineer from "fixing" something that was deliberate.
- **Constraints not visible in the code.** "We can't use AWS because of compliance requirements." "Response times must be under 200ms because of the partner API contract."
- **Rejected alternatives when the rejection is non-obvious.** If you considered GraphQL and picked REST for subtle reasons, record it; otherwise someone will suggest GraphQL again in six months.
