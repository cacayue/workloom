# LIGHT Change Contract

`LIGHT` 是 `rd-harness-auto` 的本地交付模式，不是 Test Governance Profile，也不产生 AIDLC Initiative 或 Delivery Gates execution package。

## Required input

- `basisRef`: 已接受规则、已批准设计、明确需求或可复现缺陷的引用。
- Actual and expected behavior: 可检查的差异。
- `allowedPaths`: 本次可修改的仓库相对路径。
- Verification: 使用仓库原生入口的精确检查命令或可重复的页面断言。
- Necessity: 行为差异、已有解法（复用点或不足原因）与最小改动范围。
- Authorization: 覆盖当前修复、验证和审查；commit、push、merge、发布仍单独判断。

## Eligibility and execution

Choose LIGHT only when the evidence makes expected behavior clear and the final diff can stay inside `allowedPaths`. Search for existing coverage, make the smallest coherent change, and select the verification scope from the actual diff: `FOCUSED`, `AFFECTED`, or `FULL`.

Before implementation, record the basis, necessity answers, allowed paths, and planned verification. Ordinary defects are reproduced before the fix; TDD applies only when the task or an applicable project rule explicitly requires it. Before handoff, compare `git diff --name-only` with the allowed paths, run the selected checks, and complete the LIGHT acceptance route.

Explicit TDD on this route uses the repository-native red-green cycle; record the failing assertion and the pass evidence in the same concise record. It does not require `planRef`, `testGovernanceRef`, or an AIDLC Unit.

For an unreachable endpoint, check the actual address, route and deployment configuration. A deployment-configuration fix that does not change routing or contract semantics may stay LIGHT; fix only the necessary configuration and do not add a compatibility interface. A routing or public-contract change follows the escalation conditions below.

For frontend implementation and authorized rework, follow [Frontend Execution](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/frontend-execution.md). Record the native owner, external conversation/worktree, execution state and recovery evidence in the same concise change record. The delivery mode retains its existing authorization and artifact boundaries when an external executor performs the work.

The concise change record contains the basis, necessity answers, allowed paths, old-path/architecture-sync conclusion (N/A with the reason when unchanged), selected and unrun checks, final diff reference, review result, residual concerns, and the one next action. It belongs in the owning Issue comment or delivery handoff; it does not create `.gos/rd` state.

`DONE` on this route means the bounded record's required checks passed and the diff was reconciled. It never creates human acceptance or release authorization.

For selected business/API/Browser verification before acceptance, call [business-flow-test](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/business-flow-test/SKILL.md) with the LIGHT record and existing authorization. Routine unit/component regression keeps its native commands. Complete required checks before the normal handoff; missing proof returns to the original verification owner. A deferred live check retains its business gap.

For browser verification, follow the canonical Testing Standards Browser Acceptance protocol. Record the actual driver, same-tab observation window, user-visible result, health completeness, and any visual findings in this same change record. Limit the observations to the authorized repair; missing or truncated evidence leaves that verification scope blocked.

## Escalate to STANDARD

Stop the LIGHT route and return to `rd-harness-auto` when any of these becomes true:

- A business rule, UI state, permission rule, Interface, or acceptance target needs a new decision.
- The change affects authentication, payments, migrations, Gateway routing behavior, a public contract, a core Journey, or a cross-service contract.
- The final diff exceeds `allowedPaths`, or no reliable verification can be selected.
- The requested work is release, production write, merge, push, or AIDLC package execution.

Retain completed investigation and evidence. Resolve blocked AIDLC package execution through the STANDARD route and its development authorization.
