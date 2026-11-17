# Task Coordination

Classify every open item before choosing an action:

| Class | Evidence or decision owner | Handling |
| --- | --- | --- |
| `CODE_FACT` | Agent | Read the repository, configuration, tests, or generated assets. Cite the file, symbol or heading, real call chain, command, and observed result. Delegate a bounded read-only Scout investigation when it spans independent paths. |
| `ENGINEERING_CHOICE` | Human confirms the grilling plan; Root or Worker executes within that approval | During grilling, investigate and recommend with alternatives and impact for Human confirmation. Reuse existing confirmation when its premises and outcome hold; implement in-scope details under the existing authorization. |
| `BUSINESS_OR_ARCHITECTURE_DECISION` | Human owner through the existing controlled decision | Present the smallest decision with its impact and evidence. Pause the dependent action until the decision is recorded and readable. |

For an implementation recommendation, cite the current implementation and relevant rules, the smallest reusable change, and how to verify the outcome. Include call chains and framework versions when they affect the choice. Missing decision-critical evidence blocks only the dependent action under the stage contract.

Use the shared [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md) for
Human decision reuse, semantic re-authorization, Unit permission envelopes,
task-file refinements, and local recovery. Stage Skills may add evidence
requirements, while their re-authorization rules remain consistent with that
contract.

Root owns the objective, scope, dependencies, user decisions, and final acceptance. A Scout performs a bounded read-only investigation and returns conclusion, evidence anchors, impact, unknowns, and checks. A Worker owns one continuous delivery scope, its allowed paths, implementation, and verification. A Reviewer independently checks the diff, evidence, and authorization after the Worker stops when a project rule, the user, or a security/permission, money/accounting, data-migration, public-contract or cross-service risk requires it; otherwise the current owner reconciles the same checklist. Root handles a short search or small analysis directly; cross-directory investigation, sustained implementation, and triggered independent review use the corresponding role.

## Independent review trigger

Use an independent read-only Reviewer when a project rule or the user requires it, or when the change affects security/permissions, money or accounting, data migration, a public Interface, or cross-service behavior. Otherwise the current owner reconciles the same checklist. Existing frontend and vertical-slice QA requirements keep their own triggers.

Each delegated task states its objective, allowed paths, input refs, expected artifacts, checks, and stop condition. Shared files, browser sessions, and external executions have one owner at a time. A technical adjustment inside the approved paths is recorded as a scope update; a business, security, architecture, authorization, or external-write change returns to Root for a Human decision. Keep the original stage, valid authorization, and existing WIP while recovering.
