---
name: mattpocock::grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

When the discussion belongs to an RD Initiative, read [Project Adapter](../PROJECT_ADAPTER.md) and the current Initiative decisions before opening the frontier. Resolve applicable confirmation from the decision log/active view; a draft document status is not the current authorization.

Before opening the frontier, classify every item as `CODE_FACT`, `ENGINEERING_CHOICE`, or `BUSINESS_OR_ARCHITECTURE_DECISION`:

- `CODE_FACT`: inspect the repository or assigned source. Capture the file, symbol or heading, real call chain, command, and observed result. Delegate a bounded read-only Scout investigation with a fresh context window for independent paths.
- `ENGINEERING_CHOICE`: investigate existing project patterns and propose the smallest suitable implementation. Present the reusable implementation, project norm/version, alternatives, recommendation, impact, and observable verification for Human confirmation.
- `BUSINESS_OR_ARCHITECTURE_DECISION`: show the evidence, alternatives, impact, and decision owner. Ask the Human owner and wait for the controlled decision before dependent work.

The Agent owns fact-finding and recommendations. The Human owner confirms the final grilling plan, including its material engineering choices. Reuse a recorded confirmation when its premises and outcome still hold; reopen only the affected choice when new evidence changes them. Implementation details within that confirmed plan remain with the authorized execution stage. A technical recommendation carries source/call-chain, project norm/version, reuse/minimal-change, and observable-verification references.

Before adding a question, follow the supplied artifacts to their current accepted decisions and check whether it is already answered. Missing code, an old draft's PENDING label, or a new Agent session does not reopen an accepted product rule or ownership decision. Cite the applicable confirmation; ask again only when new evidence changes its premises or the requested outcome, and identify that change.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the user's answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one. Include the classification, source refs, current owner, and observable check with each frontier item.

Finding _facts_ is your job. When a frontier question needs a fact from the environment (filesystem, tools, etc.), read it directly for a short lookup or dispatch a bounded Scout; ask the user only for the decision. A running exploration is an unsettled prerequisite, so only the questions downstream of it wait for the Scout; ask the rest of the frontier now. Present unresolved plan choices to the Human owner and wait for confirmation; reference settled choices without asking for the same confirmation again.

The session is done when the in-scope frontier is empty and the Human owner has confirmed the final plan. A recommendation, silence, or an Agent summary is not approval. Return a compact result with `factRefs`, `choiceRefs`, `decisionRefs`, `openQuestions`, `verification`, and one `nextAction`. Persistent writes use the Project Adapter's source location and the user's confirmed decision.
