---
name: mattpocock::grill-with-docs
description: A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
disable-model-invocation: true
---

Read [Project Adapter](../PROJECT_ADAPTER.md) before starting.

Use the Project Adapter to resolve the Initiative, plan, glossary, and decision sources before the discussion. Load and use the installed `mattpocock::grilling` entry through the current host capability; load `mattpocock::domain-modeling` when terminology, a glossary entry, or a durable decision requires domain review.

Pass the adapter's source refs and the current accepted decisions into the discussion. Return `factRefs`, `choiceRefs`, `decisionRefs`, `openQuestions`, `verification`, and one `nextAction` so the calling PM or Root can consume the result without copying prose.

Record the Human confirmation of the final plan and its material engineering choices, or preserve the open questions. Reuse an applicable recorded confirmation; Agent recommendations and silence do not authorize a plan.

Persist only to the adapter's mapped source: confirmed terminology to the Handbook glossary, durable architecture decisions to `docs/02-decisions/`, and Initiative decisions to `.gos/rd/initiatives/<initiative-id>/decisions.jsonl`. A missing Initiative or plan reference returns `NEEDS_CONTEXT`; an unresolved business or architecture decision keeps dependent work pending.
