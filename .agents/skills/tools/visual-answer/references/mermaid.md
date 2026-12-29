# Mermaid production

Use dedicated notation when ordering, cardinality or lifecycle semantics matter. The [mermaid-diagrams skill](https://github.com/softaworks/agent-toolkit/blob/main/skills/mermaid-diagrams/SKILL.md) informs diagram selection. The bundled renderer uses pinned official Mermaid CLI; the original Skill is not a runtime dependency.

## Choose the notation

| View | Notation | Check |
| --- | --- | --- |
| Flow / decision | `flowchart` | Branch conditions, loops, outcomes |
| Ordered messages | `sequenceDiagram` | Participants, replies, alt/loop/par, sync/async arrows |
| Lifecycle | `stateDiagram-v2` | Initial/final states, guards, allowed transitions |
| Entity relations | `erDiagram` | PK/FK, optionality, cardinality |
| Type relations | `classDiagram` | Inheritance, composition, multiplicities |
| Schedule | `gantt` | Dates, durations, dependencies, milestones |
| Journey | `journey` | Actors and stages; evidence for ratings |

Keep facts and labels consistent. Mark proposed relationships. Render with [the bundled commands](backends.md), inspect actual images, and retain `.mmd` sources. Consult [official syntax](https://mermaid.js.org/intro/syntax-reference.html) only for the required construct when uncertain.

## Four executable examples

These are tested fixtures, with invented example facts clearly limited to the sample:

- [Sequence](../../../../servers/visual-answer-runtime/test/fixtures/sequence.mmd): request/payment, success/failure alternatives and parallel notifications. Inspect top-to-bottom order and `par` branches.
- [State machine](../../../../servers/visual-answer-runtime/test/fixtures/state.mmd): initial/final, payment retry and cancellation. Check allowed transitions and terminal states.
- [ER](../../../../servers/visual-answer-runtime/test/fixtures/er.mmd): customer/order/line/product, PK/FK and one-to-many relationships. Read both ends of each relationship.
- [Gantt](../../../../servers/visual-answer-runtime/test/fixtures/gantt.mmd): dated tasks, joint dependencies and a milestone. Daily ticks avoid duplicate date labels for this short schedule; adapt tick spacing to the actual timespan.

A source-only request needs source review and honest parser status. A requested image requires actual parse/export and visual inspection. Successful parsing does not establish business correctness. Strict BPMN needs a compatible engine; generic flowchart groups do not establish BPMN conformance.
