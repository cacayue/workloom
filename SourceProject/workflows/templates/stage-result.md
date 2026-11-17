# Stage Result

For applicable domain-map-bound plans, record the exact map/Unit/flow hashes,
domain task completion and missing evidence in the existing result sections.
Separate scaffold readiness, backend/frontend behavior, seam integration and
final flow acceptance. Structural validation grants no ownership approval.

- `status`: `DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`
- `resultContractVersion`: `rd-harness-stage-result/2`；缺失、当前与未知值的解释按 [Initiative Contract](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/initiative-contract.md#stage-result-contract-version)
- `stage`:
- `skill`:
- `initiativeId`:
- `objectRefs`:
- `decisionRefs`:
- `gitRef`:
- `timestamp`:

## Responsibility and Scope

- `rootOwner`:
- `workerOwner`:
- `reviewerOwner`:
- `allowedPaths`:
- `taskPaths`:
- `actualChangedFiles`:
- `scopeState`: `WITHIN_SCOPE | TECHNICAL_CHANGE_PENDING_REVIEW | DECISION_REQUIRED | BLOCKED`
- `scopeChangeRefs`:
- `sharedResourceOwners`:

`allowedPaths` records the Unit permission envelope. `taskPaths` records the
Domain Map execution refinement, and `actualChangedFiles` records observed
diff evidence; each is checked separately. A local Unit blocker and its
dependency chain are recorded in the existing task/blocker fields while
independent authorized work remains eligible. A global authorization failure
stops all Units.

## Path Retirement and Architecture Sync

- `retiredPaths`: `<path> — deleted: <no-consumer evidence> | retained: <dependency>, owner, exit condition`
- `architectureSync`: `UPDATED: <decision/baseline ref> | NOT_APPLICABLE: <reason>`

Record this when the change replaces or removes an existing path or alters
responsibilities, public interfaces, dependency direction, a source of truth,
or a compatibility strategy. Pure content edits use `NOT_APPLICABLE` with the
reason; frozen documents stay read-only.

## Initiative Binding

- `repoRoot`:
- `worktreePath`:
- `branch`:
- `baseRef`:
- `head`:
- `bindingStatus`: `PASSED | BLOCKED`

## Verification Handoff（conditional Browser / Visual）

当现有 Test Intent / Test Selection Result 依据 `Lowest Effective Boundary`
要求独立 Desktop 产生 Browser 或 Visual evidence 时填写；其余情况全部填
`NOT_APPLICABLE`。本节只保存链接和当前恢复状态，完整 Verification Issue
与 `[VERIFICATION]` Result 保留在管理 Issue comments 中。

- `verificationRef`: `#<verification-issue> | NOT_APPLICABLE`
- `targetRevision`: `<branch>@<commit>`；必须与 `gitRef` / `head` 一致
- `verificationRunId`: `<single run identity> | NOT_APPLICABLE`
- `parentCurrentState`: `WAITING_FOR_VERIFICATION | REVIEW_READY | FIX_REQUIRED | NOT_APPLICABLE`
- `parentNextAction`: `DESKTOP_VERIFY | CLI_CONTINUE | CLI_FIX | NOT_APPLICABLE`
- `resultRef`: `#<verification-comment> | PENDING | NOT_APPLICABLE`
- `resultVerdict`: `PASS | FAIL | BLOCKED | PENDING | NOT_APPLICABLE`
- `resultNextAction`: `CLI_CONTINUE | CLI_FIX | PRECONDITION_REQUIRED | NOT_APPLICABLE`
- `basisRefs`: `testIntentRef / testSelectionResultRef / lowestEffectiveBoundary`

固定不变量：`one verification issue = one target revision + one verification run`。
Revision 变化、重试或需要新运行的前置条件恢复均创建新的
Verification Issue；Stage Result 继续由 Test Governance 保存测试选择、
selected/run/unrun 与停止证据。Desktop verifier 只验证并追加 Result，保持
代码、Runtime 配置和未经授权数据不变。

## Delivered Artifacts

| Path / Ref | Purpose | State |
| --- | --- | --- |
|  |  |  |

## Management Repository Documentation Synchronization

- `ruleRef`: 管理仓相对路径 `docs/workflows/rd-documentation.md`
- `resolvedManagementRepository`:
- `resolvedRevision`: 已发布并回读的完整管理仓 commit；未核验填 `UNKNOWN`
- `officialRuleUrl`: `https://github.com/66cafe/66cafe_development/blob/<resolvedRevision>/docs/workflows/rd-documentation.md`（仅在固定来源摘要匹配后填写）

| Object | Trigger / Decision | Management Ref | Action | local | committed | pushed | merged | Readback | Error | Retry |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Issue current plan / required comment / durable knowledge / design reference |  |  | `CHECKED | UPDATED | NOT_APPLICABLE | PENDING` | `YES | NO | UNKNOWN | NOT_APPLICABLE` | `YES | NO | UNKNOWN | NOT_APPLICABLE` | `YES | NO | UNKNOWN | NOT_APPLICABLE` | `YES | NO | UNKNOWN | NOT_APPLICABLE` |  |  |  |

Resolve the management repository from Initiative coordinates. A local worktree path is evidence only and never the resolver. Record `UPDATED` only after the target was written and read back. For an Issue comment or other object without a Git commit lifecycle, use `NOT_APPLICABLE` for the relevant Git-state cells. Use `UNKNOWN` until the fact was checked. A management-repository/network failure preserves the product-stage result, records `PENDING`, and supplies a retry action.

## Evidence

### Acceptance phase execution（STANDARD且绑定Main Flow时）

其他阶段或不适用任务填NOT_APPLICABLE。复用Receive / Prepare / Diagnose /
Verify delivery / Observe UI / Decide；可按当前风险合并，不新增阶段枚举。

- `executionPlanRef`: 既有测试计划/Feature Card执行进度入口
- `acceptanceSelectionResultRef`: 当前Acceptance执行批次；保留Develop结果引用
- `currentPhase / testedBindingRef / mainFlowRef`:

| Phase | Selected flow branches / Test Intents | Entry prerequisites | Executor / expected observable result | Evidence / result | Completion or recovery / owner |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

### Main Flow progress（适用Acceptance时）

按Main Flow Contract的Acceptance progress view，从本阶段执行记录生成实际步骤和
正常/失败/恢复分支的Mermaid图；附🟢已证/🟡部分/🔴阻塞/⚪未运行图例。
保持原流程事实源不变，说明图示的测试层与范围；无Main Flow任务填NOT_APPLICABLE。

| Flow step / branch / Intent | Local evidence | Live runtime / Browser evidence | Remaining checks / status | Owner / recovery / next action |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### Feedback readback

| Phase / attempt | Selection result ref | Test plan/card progress ref | Stage Result view | Write / readback result | Pending feedback / owner |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |

各阶段完成、阻塞及修复复验后回写并回读；当前执行区与原始证据一致，历史结果保留。
计划的预期/范围变化交Plan/Review，执行回写不修改受保护输入。

### Gate results

| Gate | Status | Command / Action | Exit code | Artifact |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

Evidence status：`PASSED | FAILED | BLOCKED | NOT_RUN | NOT_APPLICABLE | NOT_AUTHORIZED`。

`LOCAL_LIGHT` 只填写本阶段实际选择的 Gate；未运行的计划项进入 Test Governance 的 Unrun。`GOVERNED_EXPANDED` 按授权范围分别记录 source、runtime、E2E、manual、migration 与 release。

### Pre-Acceptance verification handoff

Develop交接前将已选测试、执行报告、最终相关diff及当前context/run绑定到以上Gate/Evidence与
Test Governance结果。业务验证执行使用business-flow-test；阶段枚举与既有字段不变。
Acceptance复核本包，缺必需证据返回原测试owner；required失败/缺失不判完成。
LIGHT/直接测试使用原简短记录。已有Desktop Verification Issue/Result仍按原合同消费。

## Delivery State

Record applicable delivery dimensions independently; these rows do not replace the
top-level stage status. In PM/Plan, omit dimensions outside that stage (including
product implementation); report planning artifacts under Delivered Artifacts.
For in-scope implementation, retain its actual partial/blocking state and gaps.

| Dimension | Status | Actual result / evidence ref | Owner | Recovery / next action |
| --- | --- | --- | --- | --- |
| implementation | `DONE | PARTIAL | BLOCKED` |  |  |  |
| tests | `PASSED | FAILED | NOT_RUN | NOT_AUTHORIZED` |  |  |  |
| business acceptance | `APPROVED | REVISE | PENDING` |  |  |  |
| release | `NOT_STARTED | AUTHORIZED | COMPLETED | BLOCKED` |  |  |  |

For `--unit` recovery, record the selected Unit outcome separately from the
overall stage result, re-run its dependency closure in the current round, and
mark every unselected Unit `NOT_RUN`. Historical PASS remains a reference only.

### Acceptance Summary

Acceptance 阶段填写；其他阶段填 `NOT_APPLICABLE`。

- `deliveredContent`: 本次范围实际交付的内容与路径/ref
- `verificationBasis`: 命令、候选与证据 refs；含 selected/run/unrun
- `residualRisk`: 剩余风险、owner 与触发条件；无则写 `none`
- `nextAction`: 唯一下一动作（人工验收、补证、返工或发布授权）

### Evidence Recovery（跨路径或会话交接时填写）

使用既有 manifest/index 引用，逐项记录受影响断言；完整合同见
`docs2/testing/ai-first/artifacts-and-verdicts.md` 的“固定证据恢复”。

- `taskRef / approvalRefs`: 实际任务及批准引用；缺失填 `UNKNOWN`
- `sourceRefs`: M/P 相关 commit/ref；与本次验证器版本分别记录
- `testedBindingRef`: 被测 HEAD、相关 dirty 内容的 manifest 及固定 source snapshot
- `originalRunId / historicalResultRef / testSelectionRef`: 原运行、结果及原命令入口
- `sourceManifestRef / artifactIndexRef`: 相对位置及来自独立交接记录的预期摘要
- `artifactLocation / accessScope`: 显式根目录与可访问范围；本机临时包填 `local-only`
- `custodian / expiresAt`: 已知事实；未知填 `UNKNOWN`
- `validatorRef / recoveryCommand / recoveryEvidenceRef`: 当前工具版本、实际命令及本轮输出
- `recoveryResults`: 本机换目录、新会话、另一真实机器分别记录 `PASS | FAIL | BLOCKED | NOT_RUN`
- `affectedAssertions / missingEvidence / recoveryOwner / recoveryAction`: 按断言列缺口和恢复条件

恢复校验仅证明对应字节和来源绑定。历史结果保留原范围；新断言缺少必需证据时仍为
`BLOCKED`。`PRECONDITION_REQUIRED` 保留在 `resultNextAction`；Parent 恢复路由沿用
`github-issue-first-delivery` 的责任归属映射。历史原始字段保留引用，不补造新批准或结果。

## Test Governance（Plan / Review / Develop / Acceptance 填写）

这些阶段读取 [Test Governance 结果字段](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/templates/test-governance-result.md)，将所选 Profile 与适用条件节填写在这里。
其他阶段不加载该字段模板。既有字段、状态和证据仍留本 Stage Result。

## Capability Results

| Skill Ref | Requirement | Preflight | Observed | Consumed | Limit | Result | Fault Class | Result Ref | Fallback |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  | `required | conditional | user-requested` |  |  |  |  |  |  |  |  |

Capability result refs record `executionMode`、`route`、`faultClass`、`observedAttempt`、`consumedAttempt`、`attemptsRemaining` 与 `recovery`。Policy/preflight rejection 可被观察，同时保持 `consumedAttempt: false`。

## Concerns and Next Skill

- `blockingFindings`:
- `residualConcerns`:
- `recommendedNextSkill`:
- `requiredInputs`:
- `requiredDecision`:

## Recovery Handoff

- `latestDecisionRefs`:
- `currentWorktreeState`:
- `actualResultRefs`:
- `unresolvedItems`:
- `preservedWipRefs`:
- `nextAction`:
- `handoffOwner`:
- `managementIssueRef`:
- `latestCommentCursor`:
- `planRevision`:
- `firstRead`:
- `firstCommand`:
- `externalExecution`: `STOPPED | CONFIRMED_RUNNING | UNKNOWN | NOT_APPLICABLE`

For frontend execution, link the owning Worker's execution evidence through `actualResultRefs` and `firstRead`. Preserve its external conversation/worktree, actual model/options, repair history and process state across stage handoffs; [Frontend Execution](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/frontend-execution.md) owns dispatch and recovery behavior.

Recovery continues under the existing authorization after current decision,
worktree, WIP, and process checks. A semantic scope, behavior, protected-input,
acceptance, or permission change routes to Review; a Worker/session handoff
alone is recorded as recovery evidence.
