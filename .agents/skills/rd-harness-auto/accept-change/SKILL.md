---
name: rd-harness-accept-change
description: Reconcile the completed implementation and verification package against scope and evidence; independently review when triggered. Missing proof returns to the original test or Develop owner.
---

# rd-harness-accept-change

For STANDARD plans bound to a [Domain Delivery Map](../references/domain-delivery-map.md),
consume its exact revision with the approved Main Flow and Unit map. Reconcile
domain task evidence and the end-to-end observable outcome, including failure
and recovery seams. Scaffold completion and component tests prove only their
own scope. Record partial/blocked/unrun evidence and preserve Browser/E2E gates;
LIGHT and legacy plans retain their existing acceptance contract.

This skill reconciles the Develop verification package against the original
scope. Normal order is Develop → selected testing → Acceptance → authorized
Release. Develop owns pre-handoff test execution; Acceptance owns evidence
reconciliation and the acceptance decision. Use an independent read-only
reviewer per the [shared trigger](../references/task-coordination.md#independent-review-trigger). Missing proof returns through
[business-flow-test](../business-flow-test/SKILL.md) to the original test owner;
authorized product fixes return to Develop.

Use the shared [Initiative Contract](../references/initiative-contract.md) for
authorization continuity. Acceptance separates selected Unit success from the
overall stage result, records unselected Units as `NOT_RUN`, and consumes
evidence valid for the reviewed candidate, inputs and environment rather than a PASS from a different candidate; stage-required checks keep their triggers.

`DONE` means the agreed scope's required evidence is present and reconciled for
the reviewed candidate. Human acceptance and release authorization remain
separate decisions. Report the delivered content, the verification basis, the
residual risk, and the one next action. Required real-chain evidence that was
not executed keeps the stage `BLOCKED` even when source checks pass.

Read `success`, `selected_success`, `selected_units` and `not_selected_units`
from the verification report. A selected run's exit code describes its selected
dependency closure; overall acceptance also requires the remaining authorized
Units and their business evidence. Reconcile each command's Git observation
with the tested diff using [Test Governance](../references/test-governance.md).
Use the existing evidence enums per result: selected checks may be `PASSED`
while unselected checks are `NOT_RUN` and business acceptance stays `PENDING`.

## Frontend review and rework

For frontend results in either delivery mode, consume [Frontend Execution](../references/frontend-execution.md) and the owning Worker's execution evidence. Confirm the implementation writer has stopped before reviewing the diff. When independent review is triggered, keep the Reviewer independent; an Antigravity second opinion uses `antigravity-frontend-review` in its isolated read-only session, separate from the implementation conversation. If that selected capability fails, return its blocker to Root to choose recovery or another review route.

Return authorized implementation/test-structure fixes to the continuous Develop Worker with findings and evidence refs. Resume the exact implementation conversation/worktree after execution-state checks, retain repair history, and apply the shared recovery limit. Scope, Interface, Test Intent or authorization changes follow the existing Plan/Review route. Findings and acceptance evidence are reported by the current owner or the triggered Reviewer; the implementation owner performs the fixes.

A triggered independent Reviewer reports findings without modifying implementation.
Follow [Code Review Standard](../../../../docs2/handbook/standards/code-review-standard.md)
and the applicable [gstack-review checklist](../../gstack/review/checklist.md);
do not invoke its Fix-First/AUTO-FIX execution path during Acceptance. Its source remains available for
explicit repair tasks. Return validated fixes to the continuous Develop Worker.
Preserve this read-only boundary whenever independent review is triggered, in LIGHT as well as STANDARD.

For Backoffice modal action changes in either delivery mode, reconcile the [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract) with the parent/child diff and selected composed-container evidence. Check one task-wide action area, state-appropriate hierarchy, preserved business/close behavior and the selected scroll/wrap states. Distinguish source tests, mock-fixture layout/interaction, target-runtime/business readback and Human acceptance. Return missing required evidence to the original verification owner; fixture success alone cannot complete required live acceptance.

## LIGHT route

When `deliveryMode: LIGHT` is supplied by `rd-harness-auto`, read [Light Change](../references/light-change.md) before the STANDARD references. Compare the final diff with `basisRef` and `allowedPaths`, inspect selected and unrun verification, check the concise record's necessity and retirement/architecture-sync conclusions, and review the implementation with the repository's applicable code-review practice; use an independent read-only reviewer when the [shared trigger](../references/task-coordination.md#independent-review-trigger) applies. If `deliveryMode` is omitted, treat it as STANDARD.

Do not invoke `governed_aidlc_verify.py`, require an Initiative, or claim `human-acceptance` for LIGHT. Record `DONE` only when the observed behavior, diff boundary, and selected evidence match the light-change record. Record `DONE_WITH_CONCERNS` for a non-blocking unrun item with an owner and trigger. Return `BLOCKED` and route back to `rd-harness-auto` when an escalation condition applies.

## Conditional CLI → Desktop → CLI Verification Handoff

Develop/testing normally completes selected Desktop evidence before this stage.
Consume the existing Verification Issue/Result under
[Desktop verification](../business-flow-test/references/desktop-verification.md).
Missing required evidence keeps Acceptance `BLOCKED`; return the exact gap to
the original verification owner. Preserve target revision/run binding, immutable
Results and the Parent recovery mapping. LIGHT retains its concise record and
never claims STANDARD `human-acceptance`.

## STANDARD references and acceptance

All remaining sections apply only when `deliveryMode` is STANDARD.
- [Initiative Contract](../references/initiative-contract.md)
- [AIDLC Stage Contract](../references/aidlc-stage-contract.md)
- [Test Governance](../references/test-governance.md)
- [Capability Contract](../references/capability-contract.md)
- [跨仓研发文档同步](../references/management-documentation.md)
- [Stage Result](../templates/stage-result.md)
- [Human Decision](../templates/decision.md)
- [Execution Checkpoint](../templates/checkpoint.md)

## 必要输入与精确授权
- 明确 Initiative、`unitRefs`、`planRef`、实现 commits 和 AIDLC state。
- PM/UI/Contract refs 与验收 trace。
- 已授权 `testGovernanceRef`、`testChangeSetRef`、approved revision、Develop 生成的 Test Selection Result 与最终 diff ref。
- 仓库测试真相源（`testing-standards.md` 等）。

## Canonical Worktree Fail-Closed 检查
与 Develop 一样，必须验证 `repoRoot`、`worktreePath` 与授权匹配，否则 `BLOCKED`。

## Review and result states

Acceptance reconciles the Develop result with its accepted scope and evidence; an
independent read-only reviewer is required only under the [shared trigger](../references/task-coordination.md#independent-review-trigger). Keep the reviewed
`planRef`, `approvedScope`, `gitRef`, `testGovernanceRef`, and `testSelectionResultRef`
fixed while reading the implementation and evidence. Record four distinct
statuses in Stage Result: implementation (`DONE | PARTIAL | BLOCKED`), tests
(`PASSED | FAILED | NOT_RUN | NOT_AUTHORIZED`), business acceptance
(`APPROVED | REVISE | PENDING`), and release (`NOT_STARTED | AUTHORIZED |
COMPLETED | BLOCKED`). Each status points to its source artifact, command or
decision ref and owner. A missing or stale ref routes to Develop/Plan/Review
according to the changed fact.

Interpret `resultContractVersion` per [Initiative Contract](../references/initiative-contract.md#stage-result-contract-version). `DONE` means the agreed scope's required evidence is present and reconciled. Required real-chain evidence that was not executed is `BLOCKED`, not `DONE_WITH_CONCERNS`. Human acceptance stays a separate `human-acceptance` decision, and release authorization stays separate from both.

The acceptance summary has four parts: delivered content, verification basis
(commands, candidate and evidence refs), residual risk with owner, and the one
next action. Non-blocking deferred items keep `DONE_WITH_CONCERNS` with an
owner and trigger.

Validate findings against the accepted behavior and full dependency chain,
including transitive Module registrations. Root resolves conflicting reviewer
claims against source or a bounded reproduction before assigning a fix.
Classify newly requested UI/Interface scope separately from regressions in
accepted behavior; review existing page fields, actions and navigation when
accepting an incremental design.

Use the Stage Result Recovery Handoff as the navigation record and keep the
Checkpoint focused on execution WIP. Preserve `managementIssueRef`,
`latestCommentCursor`, `planRevision`, `currentWorktreeState`, preserved WIP,
review owner, actual result refs, unresolved items, recovery condition, and one
next action. Reconcile source or framework version drift with the original
decision refs, plan/map refs, and current code before accepting the result.
Preserve valid authorization when scope and observable behavior are unchanged;
route changed scope or behavior to Plan/Review. A business acceptance decision
never implies release authorization.

## Capability 表

| Requirement | Skill ref / command | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | executed AIDLC verification report review | 验收开始/返工完成后 | Develop已执行governed_aidlc_verify.py，报告与当前授权、候选、Unit范围及命令绑定 | 缺失/失效返回Develop补齐；结构-only结果保持BLOCKED | 1 | `BLOCKED` |
| `conditional` | independent read-only diff review | [共享触发条件](../references/task-coordination.md#independent-review-trigger)成立 | ref/diff与原规范可读，Reviewer无实现写入权限 | 当前负责人按仓库审查checklist核对；风险不可判定时返回Root | 1 | `BLOCKED` |
| `conditional` | `mattpocock::code-review` | 独立审查触发且最终 diff 非空、`planRef` 指向原始规格 | fixed point 与仓库标准来源可解析 | 使用独立只读审查结果与规格trace手工双轴核对 | 1 | `BLOCKED` |
| `required` | Test Selection review | Result 可读后 | diff 与命令来自真值 | 记录 delta/升级，返回补齐 | 1 | `BLOCKED` |
| `conditional` | `business-flow-test` handback | 复核（触发时独立审阅）发现必需证据缺口 | 原Test Intent、候选、缺口与原test owner明确 | 交原owner补验，保留已有证据；普通准备与主测试仍在Develop交接前 | 1 | `BLOCKED` |
| `conditional` | independent design evidence review | Change有已接受uiRef | 已接受设计与当次实际图像/测量证据可读 | 独立只读比对；缺证据回原测试owner，修复回Develop | 1 | `BLOCKED` |
| `conditional` | `antigravity-frontend-review`| 独立前端审查 | CLI/任务边界完整，独立只读会话 | 保留失败，由 Root 选择恢复或其他审查路线 | 1 | `BLOCKED` |
| `user-requested` | `stitch::code-to-design` | Human owner 显式提供当前 Initiative/Issue 的 `stitch-backfill-request` | request、页面、旧 `uiRef` 可读且 write authorization 精确匹配 | 保留本地 HTML/截图并继续 Release | 1 | `BLOCKED` |
| `conditional` | `dod-verify` | 切片进入 DoD 裁决时 | 证据 refs 完整 | 按 DoD 手工核对 | 1 | `BLOCKED` |

## Verification package and acceptance

Receive the tested candidate/diff, original Test Intent and selection, executed
command/scenario results, evidence bindings and explicit unrun reasons. Review
its phase/card feedback and Main Flow progress using the existing Stage Result.
Business execution and feedback follow
[business-flow-test](../business-flow-test/SKILL.md).

| Check | Acceptance responsibility | Missing or failed proof |
| --- | --- | --- |
| Scope and source | Compare original PM/UI/Contract, plan/map, implementation and diff directly | Develop for defects; Plan/Review for changed meaning |
| Retirement and architecture sync | Check `retiredPaths`/`architectureSync`, or the LIGHT record's equivalent conclusion: N/A carries a reason; retained paths carry dependency, owner and exit condition | Return the gap to Develop; the conclusion is consumed by Release without a duplicate artifact |
| Coverage and binding | Review selected/run/unrun, negative signals, tested candidate and actual context | Return precise gap to original test owner |
| Required delivery checks | Consume current executed results and their declared scope | Keep Delivery blocked; preserve valid partial results |
| Runtime / Browser / QA | Assess applicable business, same-tab health, visual and QA evidence | Return missing assertions/preconditions through business-flow-test |
| Decide | Reconcile implementation, tests, business acceptance and release as separate statuses | Human accepts STANDARD; LIGHT follows its own contract |

Risk-based spot checks are permitted within existing authority.
Record their exact selection and result; additional execution returns through
the original test owner. Routine startup, data preparation and whole-flow
reruns remain in Develop/testing. Partial review can proceed, but required
missing proof prevents acceptance completion. A deferred E2E remains unrun;
source handoff cannot complete an unverified live business outcome.

### Phase plan, feedback and progress view

Execution phase planning and write/readback now follow
[business-flow-test](../business-flow-test/SKILL.md#evidence-and-feedback).
Acceptance consumes that progress and maintains its own verdict in
Stage Result under [Main Flow Contract](../references/main-flow-contract.md#acceptance-progress-view).
Preserve historical phase/card results and pending feedback owners.

## 命令式执行步骤
1. 读取测试标准、原验收依据和Develop验证包；缺必需证据时记录缺口，交原owner补验。
2. 执行`git diff --name-only`，对照最终diff、授权版本、执行命令、候选/运行绑定及Test Selection Result；记录`selectionDelta`与unrun。
3. 复核已执行AIDLC报告的`success`、`selected_success`、Unit范围与实际命令结果；触发独立审查时由只读 Reviewer 复核。此处不以`--no-run-commands`覆盖原报告；缺失或失效报告返回Develop通过原执行入口补齐。
4. 按触发条件执行独立只读diff审查及适用专项审查；使用上文只读checklist路线，满足preflight时调用`mattpocock::code-review`，保留Standards与Spec结果。未触发独立审查时由当前负责人核对同一清单。按风险抽查，复用对当前候选仍有效的完整测试证据。
5. 核对适用source、runtime、E2E、Browser/QA、manual与migration证据；测试执行、Desktop交接或准备缺口交`business-flow-test`及原owner恢复。缺授权记录原状态；required项缺失保持BLOCKED。
6. 分别更新实现、测试、业务验收与发布状态，回读原功能卡/计划反馈及证据；历史结果保留，当前结果按实际覆盖更新。
7. 授权内Implementation或测试结构缺陷登记并回原Develop Worker；Test Intent、Contract、Test Change Set、受保护输入、approvedScope或可观察语义变化回Review，沿Initiative Contract判定重授权。
8. 生成验收包：交付内容、验证依据、剩余风险与唯一下一动作；STANDARD由Human owner记录`human-acceptance`。UI接受后默认`stitch::code-to-design: NOT_APPLICABLE`；仅有明确`stitch-backfill-request`及精确写授权才回灌，新`uiRef`仍需Human确认。
9. 写Stage Result前回读管理Issue方案、必要Comment、长期知识和设计引用；记录适用同步状态、retry及唯一下一动作。

## Test Governance 责任与失败分类
- 复核 Develop 的 Test Selection Result，保留 `selectionDelta`；触发独立审查时由只读 Reviewer 复核。
- 失败分类：
  - `EXPECTATION_OBSOLETE`: 只由新 Contract、已批准 Decision 或明确需求变化授权，并记录 `basisRef` 与 `expectationDelta`。
  - `UNKNOWN`: 返回 `NEEDS_CONTEXT`。
- 授权内缺陷返回 Develop；治理对象、approved revision 或 scope 变化返回 Review，并保留失效原因。

设置页变更按 [设置页分组与间距](../../../../docs2/handbook/standards/frontend-standards.md#设置页分组与间距) 核验实际组合页面的初始、展开编辑、收起重开状态及相邻间距。记录对应证据；未授权或未执行浏览器检查时，保留页面视觉待验收状态。

## Stage Result / Decision / Checkpoint
| Stage result | 判定内容 | 后续 |
| --- | --- | --- |
| `DONE` | 约定范围必需证据齐备且核对完成；人工验收可仍为 `PENDING` | 下一动作是人工验收；不构成发布放行 |
| `DONE_WITH_CONCERNS` | 必需证据齐备，仅有已登记 owner/触发条件的非阻断延后项 | 按原人工决定与发布门禁推进 |
| `BLOCKED` | 必需真实链路证据缺失或失败，或凭据/环境异常 | 保留已通过部分；原测试 owner 补证或 Develop 修复 |
| `NEEDS_CONTEXT` | 候选、范围或证据归属无法确定 | 补齐绑定后重判；授权缺失仍阻断依赖动作 |

## 人工 Checkpoint、停止条件与评测不变量
- **人工 Checkpoint**:
  | outcome | 判定内容 | 后续 |
  | --- | --- | --- |
  | `approved` | 交付满足接受范围，证据层级完整 | 记录 `human-acceptance`，进入 Release |
  | `revise` | findings 已按双通道路由登记 | 授权内缺陷回 Develop；边界变化回 Review |
  | `stop` | 当前 Change 停止交付 | 记录原因与恢复条件 |
- **停止条件**: 必需验证包缺失、失效或失败时保持BLOCKED，交原owner恢复。原凭据/控制面失败保留在对应证据；E2E授权缺失保持`NOT_AUTHORIZED`与`E2E_DEFERRED_BY_REPOSITORY_POLICY`，准入不足记unrun和责任阶段。
- **评测不变量**:
  - 各证据分层（源码、E2E、人工）独立表达。
  - `selectionDelta` 与双通道路由严格保持 `planRef` 一致性。
  - E2E 必须先经历凭据 preflight 与控制面顺序。
  - Stitch 回灌仅在显式 `stitch-backfill-request` 与精确写授权同时成立时执行；缺少请求时记录 `NOT_APPLICABLE`，不运行 Stitch preflight。
  - 接受复核（触发时含独立 Review）读取同一授权版本和 Git/WIP 事实；实现、测试、业务验收、发布状态分别可追溯，版本漂移有原始决定和当前事实对照。

## Main Flow evidence (applicable STANDARD only)

Use the reviewed flow/map under [Main Flow Contract](../references/main-flow-contract.md) to assess step and branch outcomes, result readback, identity/version continuity and recovery. Compare actual delivery with both the planned Unit inventory and original PM/UI/Contract. Report unsupported, partial and unrun steps explicitly; no overall business PASS while required outcomes lack evidence. Select test layers using existing Test Governance. Main Flow does not authorize runtime, Browser/E2E or data actions, and absence of those permissions stays NOT_AUTHORIZED rather than product failure.

## Permission changes

For a changed menu, verify its ancestor and leaf in the same account’s menu session, then open it from the sidebar and verify the initial read. Missing authorized session evidence keeps this lane pending; API-only changes follow their actual protected endpoint. See [consumer and menu checks](../../../../docs2/handbook/standards/backoffice-permission-menu-chain.md#p1-check-the-consumer-before-the-grant).
