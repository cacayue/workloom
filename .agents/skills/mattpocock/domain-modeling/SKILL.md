---
name: mattpocock::domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, updating the Handbook glossary, or recording a Decision.
---

# Domain Modeling

Actively build and sharpen the project's domain model as you design. This is the *active* discipline: challenging terms, inventing edge-case scenarios, and recording the glossary and decisions when they crystallise. Read [Project Adapter](../PROJECT_ADAPTER.md) before execution; it identifies the Handbook glossary, Decisions corpus, Initiative facts, and Change artifacts used by this project.

## Project sources

| Subject | Canonical source |
| --- | --- |
| Domain terminology | `docs2/product/glossary.md` |
| Long-lived architecture decision | `.agents/notes/decisions/` |
| Initiative-specific decision | `.gos/rd/initiatives/<initiative-id>/decisions.jsonl` |
| Change specification and tasks | `.gos/rd/aidlc-docs/manifest.json` |

Read the adapter and the relevant source before changing a term or recording a decision. Preserve the existing format and route documents through the Handbook rules.

## During the session

### Challenge against the glossary

When the user uses a term that conflicts with the Handbook glossary, call it out immediately. "Your glossary defines 'cancellation' as X, but you seem to mean Y. Which is it?"

### Sharpen fuzzy language

When the user uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account': do you mean the Customer or the User? Those are different things."

### Discuss concrete scenarios

When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### Cross-reference with code

When the user states how something works, check whether the code agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible. Which is right?"

### Update the Handbook glossary inline

When a term is resolved, update `docs2/product/glossary.md` right there. Don't batch these up: capture them as they happen. Use the integration rules in [CONTEXT-FORMAT.md](./CONTEXT-FORMAT.md).

The Handbook glossary contains canonical language, not implementation notes, a scratch pad, or decision rationale.

### Offer Decisions sparingly

Only offer to create an ADR when all three are true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will wonder "why did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

If all three are present, select the adapter's Initiative record or the Decisions corpus according to the decision's scope. Use [ADR-FORMAT.md](./ADR-FORMAT.md) for project placement and format.
