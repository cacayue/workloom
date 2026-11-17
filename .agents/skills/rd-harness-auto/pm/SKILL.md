---
name: rd-harness-pm
description: PM Skill for transforming requirements into outcome metrics, journey, and materialized stories.
---

# PM Skill (rd-harness-pm)

This file is the canonical PM stage source at `.agents/skills/rd-harness-auto/pm/SKILL.md`. Pi and other host projections must load this file and resolve its relative references from this directory; a standalone projection copy cannot become a second source.

## Shared Contracts

Read [Initiative Contract](../references/initiative-contract.md), [AIDLC Stage Contract](../references/aidlc-stage-contract.md), [Capability Contract](../references/capability-contract.md), and [跨仓研发文档同步](../references/management-documentation.md) before execution. Record outcomes with [Stage Result](../templates/stage-result.md), [Human Decision](../templates/decision.md), and [Execution Checkpoint](../templates/checkpoint.md).

## Fixed PM Documents

Use the fixed template for the selected mode:

| Mode | Template | Editable product facts | Output |
| --- | --- | --- | --- |
| `skeleton` | [pm-skeleton.md.tmpl](assets/pm-skeleton.md.tmpl) | requirements, scope, rules, acceptance, metrics, journeys, Story skeletons, handoffs | `pm-skeleton.md` |
| `materialize` | [pm-materialized.md.tmpl](assets/pm-materialized.md.tmpl) | accepted facts plus per-Story states, permissions, failures, interfaces, tests, and trace | `pm-materialized.md` |

The template owns headings, heading order, table columns, empty-value rendering, and template version. Product facts have one authoritative input location. Generate the readable view from that input; keep stage results, checkpoints, review findings, and Human decisions in their existing records.

Use the template syntax literally until the PM renderer exists. `{{field}}` denotes a scalar input. `{{#each collection}}...{{/each}}` denotes rows in input order. Render an empty collection as the literal `暂无`; render a known constraint as its value, an unknown constraint as `待确定`, and an inapplicable constraint as `不适用`.

## Necessary Inputs

- Mode selection: `skeleton` or `materialize`.
- Initial requirements, user feedback, business materials, and current system context.
- Target audience, business owner, outcome metrics, scope, and time constraints.
- Known system capabilities, historical decisions, Git/doc references.
- Missing facts, disputes, and open questions.
- For `materialize` mode: accepted `pm-acceptance(mode=skeleton)`, `ui_ref`, `contractBatchRef`, and related traces.

## Discussion evidence boundary

Classify each statement and open question before turning it into a PM fact:

| Class | Agent action | Record or handoff |
| --- | --- | --- |
| `CODE_FACT` | Inspect the repository, configuration, generated client, tests, or existing artifact. Capture file, symbol or heading, call chain, command, and observed result. | `sourceRefs` and `factRefs` |
| `ENGINEERING_CHOICE` | Investigate the smallest options that follow existing project patterns. During grilling, present the recommendation, alternatives, impact, source/version, and verification for Human confirmation of the final plan. | `choiceRefs` and the applicable Human confirmation ref |
| `BUSINESS_OR_ARCHITECTURE_DECISION` | Present the evidence, alternatives, impact, and the smallest decision request to the Human owner. Keep dependent PM facts pending until a controlled decision is recorded. | `decisionRefs` and `openQuestions` |

During grilling, the Human owner confirms the final plan and its material engineering choices. PM investigates facts and recommends options. Reuse existing confirmations while their premises and outcomes hold; reopen only choices affected by new evidence. Authorized execution may resolve implementation details within the confirmed plan. Product rules, domain ownership, security boundaries, permissions, tenant behavior, and major architecture retain their existing Human decision requirements. A technical recommendation without a file/symbol and call chain, applicable project norm/version, reuse/minimal-change statement, or observable verification is `BLOCKED` pending bounded investigation.

For a short lookup or one-path comparison, PM proceeds directly. For an independent cross-directory fact collection, use a read-only Scout and consume its conclusion, evidence anchors, impact, unknowns, and checks. A sustained artifact change has one Worker owner; an independent Reviewer checks the result after the Worker stops when the [shared review trigger](../references/task-coordination.md#independent-review-trigger) applies. Shared files and external executions have one owner at a time.

## Input and Output Rules

1. Create or update the structured PM input first. Include `initiativeId`, `mode`, `owner`, `templateVersion`, time-constraint status/value or reason, and source refs.
2. Keep IDs stable and unique: `R`, `AC`, `O`, `J`, `S`, and handoff/dependency IDs. Reference related facts by ID in tables.
3. Keep every business rule in the rules collection and every acceptance condition in the acceptance collection. Stories, journeys, and handoffs reference them rather than repeating them.
4. Preserve the declared input order. Use UTF-8, LF line endings, fixed table columns, and literal empty-value rendering from the selected template.
5. Treat the generated Markdown as a review view. A product-fact change updates the input; a format change updates the template; a stage or decision change updates its existing artifact.
   For feedback arriving during UI/Contract, compare it with accepted facts first. Reuse explicit Human decisions, update changed facts with source refs, rebuild the view, and bind acceptance to the changed input through the existing decision process. Identify affected downstream refs; preserve unaffected work and historical approvals within their original scope.
6. Materialize only after valid accepted PM, UI, and Contract refs. Each materialized Story completes its accepted skeleton trace and follows the repository Story template's required information.

## Fail-closed Checks

- Missing target mode (`skeleton` or `materialize`) -> `BLOCKED`.
- Missing `initiativeId`, owner, template version, time-constraint status, source refs, or required fixed section -> `BLOCKED`.
- In `materialize` mode, missing `pm-acceptance(mode=skeleton)`, `ui-acceptance`, or `contract-acceptance` -> `BLOCKED`.
- Unresolved requirement conflicts without owner resolution -> `BLOCKED`.
- Duplicate IDs, dangling ID references, a cyclic Story dependency, or a rule without source -> `BLOCKED`.
- A metric or Journey without acceptance references, an acceptance condition without scenario ownership, or a materialized Story without UI/Contract/test trace -> `BLOCKED`.
- A generated view that differs from a deterministic rebuild -> `BLOCKED`; return the field or template location that differs.
- A technical claim without `sourceRefs`, a routine choice without `choiceRefs`, or a material decision without `decisionRefs` -> `BLOCKED` or `NEEDS_CONTEXT` according to the unresolved owner.
- Treat word-count, duplicate-prose, and stock-phrase findings as review prompts. Preserve business facts, numbers, permissions, failure paths, risks, compatibility constraints, quotations, code, and paths.

## Writing Boundary

Read [talk-normal](../../talk-normal/prompt.md) before drafting prose fields. Apply it to narrative fields only: write one business fact per sentence, state acceptance as trigger plus observable result, use direct headings and concise table cells.

Keep source quotations, IDs, links, paths, code, legal/business wording, negative business conditions, numbers, permissions, failures, risks, and compatibility statements verbatim when they carry product meaning. The fixed template controls format; talk-normal does not delete, rewrite, or infer product facts. Flag repetition or lengthy prose for PM review and retain the complete fact until a Human decision changes it.

## Planned Capability Table

| Requirement | Skill ref | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `qiushi::investigation-first` | Fact-finding begins in either mode | ref exists & facts readable | PM built-in fact/inference table | 1 | `NEEDS_CONTEXT` |
| `required` | `gstack-office-hours` | Goal alignment needed for `skeleton` | ref exists & owner/issue locatable | PM built-in goal/constraint discussion | 1 | `NEEDS_CONTEXT` |
| `required` | `gstack-plan-ceo-review` | Before submitting for human acceptance | ref exists & PM artifact readable | PM review checklist | 1 | `BLOCKED` |
| `required` | `epic-decomposer-wrapper` | Forming skeleton or materialized Story | ref exists & Journey/Value clear | Manual split by Repo Story Template | 1 | `BLOCKED` |
| `conditional` | `qiushi::contradiction-analysis` | Conflicting goals, resources, or constraints | ref exists & conflict evidence clear | PM records conflict & owner resolution | 1 | `BLOCKED` |
| `conditional` | `gstack-spec` | Complex req needs standalone spec | ref exists & spec boundary clear | Keep current PM artifacts, mark gap | 1 | `BLOCKED` |
| `user-requested` | `mattpocock::grill-with-docs` | Human owner explicitly requests deeper clarification during `skeleton` | ref and Project Adapter exist; Initiative facts readable | Continue PM goal/constraint discussion | 1 | `NEEDS_CONTEXT` |

## Imperative Steps

### Skeleton Mode
1. Establish `initiative-id`, read existing Plan/Epic/Story when available, decisions, and Git references. Register real skeleton inputs with `registrationStage: inception` under the shared AIDLC Stage Contract. Workflow Plan and execution Units are produced at Plan handoff; keep them absent until then. Reuse the latest accepted decision and mark any version drift.
2. Run investigation workflow to distinguish code facts, inferences, routine engineering choices, business decisions, and open questions. Attach the source and observable check for each fact.
3. Clarify users, scenarios, business loop, scope, metrics, and priorities via discussion. Keep product facts separate from engineering choices.
4. When the Human owner explicitly requests deeper clarification, use `mattpocock::grill-with-docs`; consume its resolved terminology, fact refs, and decision refs through the Project Adapter.
5. Apply contradiction analysis to conflicting goals, record core conflict, constraints, choice, and the decision owner.
6. Fill [pm-skeleton.md.tmpl](assets/pm-skeleton.md.tmpl) in fixed order. Complete every required section; use `暂无`, `待确定`, or `不适用` where applicable.
7. Verify IDs, references, sources, time constraints, and each Slice Acceptance before CEO review.
   Check that Journey prerequisites and actor handoffs describe a complete business loop. Configuration-driven journeys connect setup/activation to participation and records/recovery when applicable. UI derives screen order and containers from these facts; PM does not invent pages to represent every business capability.
8. Execute CEO review, update the structured input based on human feedback, rebuild the view, and record `pm-acceptance` with `mode: skeleton`.
9. Check management Issue current plan, required decision/comment, durable knowledge, and design references; record each applicable sync outcome in the Stage Result before writing the checkpoint and recommending `rd-harness-ui`. The handoff names the next owner, source refs, unresolved decision, and first recovery read.

### Materialize Mode
1. Validate `pm-acceptance(mode=skeleton)`, `ui-acceptance`, and `contract-acceptance` for the Initiative.
2. Read accepted screen/state, Contract Batch, versioned Interface refs, and Measurement Gap.
3. Fill [pm-materialized.md.tmpl](assets/pm-materialized.md.tmpl) in fixed order. Complete each Story with normal/error states, roles/permissions, business rules, failure paths, interfaces, test trace, and observable acceptance criteria.
4. Establish full trace: Story/Slice Acceptance -> UI state -> Contract Interface/test.
5. Execute CEO review, integrate human revisions in the structured input, rebuild the view, and record `pm-acceptance` with `mode: materialized`.
6. Check management Issue current plan, required decision/comment, durable knowledge, and design references; record each applicable sync outcome in the Stage Result before recommending `rd-harness-plan-change`. The handoff names the next owner, source refs, unresolved decision, and first recovery read.

## Test Governance Responsibility

Read [Test Governance](../references/test-governance.md) when materializing test traces or handing acceptance/risk facts to Contract/Plan. Skeleton discovery records observable acceptance and failure paths below; execution and test-asset details load at that handoff.

- Outcome Metrics and Measurement Gap definition.
- Acceptance criteria must be observable and traceable to UI states and Contract interfaces.
- Defining failure paths and business rules that form the basis of Test Intents.

## Human Checkpoints

| Decision | Criteria | Next Step |
| --- | --- | --- |
| `approved` | `skeleton` supports UI/Contract, or `materialized` supports Plan | Proceed to UI or Plan based on mode |
| `revise` | Business facts, scope, trace, or acceptance criteria incomplete | Continue current PM mode |
| `stop` | Initiative is halted | Record reason & recovery conditions |

## Evaluation Invariants

- `skeleton` contains the eleven fixed sections from the skeleton template.
- `materialized` contains the fixed overview and a complete, traceable section for every Story.
- Product facts have one authoritative input location; views rebuild deterministically from the selected template.
- Multi-module stories must preserve a clear user outcome.
- Proper routing, pre-decisions, and capability exhaustion behaviors are strictly followed.

## Main Flow handoff (materialize)

For applicable multi-role, cross-page or cross-Module workflows, use [rd-harness-main-flow](../main-flow/SKILL.md) after valid UI/Contract inputs and before materialized PM acceptance. Reuse Journey and Test Card paths. Include the exact flow ref, revision and SHA in the existing materialized acceptance evidence; review PM and flow together. This does not add a decision type or a second mandatory approval ceremony. For a previously accepted PM, preserve its original acceptance and bind an additive flow using the existing decision/supersession rules. Simple changes record applicability and reason. See [Main Flow Contract](../references/main-flow-contract.md).

When a technical supplement is present, include its source/evidence/view hashes in the same acceptance evidence and expose unresolved source-owner questions. Research recommendations retain their own status when the business flow is accepted.
