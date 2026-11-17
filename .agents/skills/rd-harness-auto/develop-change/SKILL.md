---
name: rd-harness-develop-change
description: Implement authorized changes and complete selected verification before Acceptance. Use native regression and business-flow-test for required business/API/Browser evidence.
---

# rd-harness-develop-change

This skill executes the develop-change stage of the RD Harness. It ensures changes are implemented, tested, and checkpointed securely without pushing.

## Frontend executor selection

For bounded frontend implementation in either delivery mode, read [Frontend Execution](../references/frontend-execution.md) before dispatch. Use Pi's `frontend` profile (`ollama/deepseek-v4.1-flash:1017`, `max` thinking) by default through one continuous native Worker. Preserve the selected mode's authorization and result records. Apply the same rule when this stage is invoked directly.

For Backoffice modal action changes, implement the [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract) from the accepted design/repair record. Trace the parent and child before moving controls; complete callers, events, locales and affected tests while retaining business handlers and state rules. Execute selected composed-container checks before handoff and label mock-fixture, target-runtime and unrun evidence separately in the existing verification package.

## LIGHT route

When `deliveryMode: LIGHT` is supplied by `rd-harness-auto`, read [Light Change](../references/light-change.md) before the STANDARD references. Validate its required input and do not consume the STANDARD inputs or run AIDLC Delivery Gates. If `deliveryMode` is omitted, treat it as STANDARD.

1. Confirm `basisRef`, authorization and `allowedPaths`; confirm or record the necessity answers and the planned verification. A genuinely missing basis or scope authorization still blocks under the rules below.
2. Inspect the relevant code and existing tests, and consume the recorded necessity answers; implement the smallest coherent change. A new fact that changes those answers is recorded as a correction, not silently ignored. TDD applies only when the task or an applicable project rule explicitly requires it.
3. Select and run the repository-native `FOCUSED`, `AFFECTED`, or `FULL` checks required by the actual diff.
4. Compare `git diff --name-only` with `allowedPaths`; any escape is `BLOCKED` and returns to `rd-harness-auto` for mode selection.
5. When business/API/Browser evidence is selected, complete it through
   [business-flow-test](../business-flow-test/SKILL.md).
   Record selected/unrun, current candidate and evidence in the LIGHT record.
6. Invoke `rd-harness-accept-change` with `deliveryMode: LIGHT` after the required
   verification package is ready. Required failure/missing proof keeps the
   repair/testing path blocked; retain explicit deferred items and valid results.

Explicit TDD on this route uses the repository-native red-green loop and the LIGHT record; the STANDARD TDD preflight does not apply.

Do not create checkpoint commits, `.gos/rd` state, AIDLC Units, or execution packages on this route. A new product rule, UI decision, Interface, authorization boundary, migration, cross-service effect, or unverified behavior escalates to STANDARD.

## Pre-Acceptance verification ownership

Own implementation and selected verification through the normal Acceptance
handoff. Native FOCUSED/AFFECTED checks provide the development loop;
[business-flow-test](../business-flow-test/SKILL.md) owns
selected business/API/Browser execution, preparation handoff, attempt history
and feedback. Pass the original intent, mode, candidate, permitted side effects,
selected checks and existing result destination. Reuse evidence that remains
valid for those facts; required full gates retain their original stage triggers.

A complete package binds the final relevant diff to commands/actions, scope,
results, current context/run and explicit unrun reasons. Required failures or
missing proof block completion, while independent authorized Units may continue.
A source-only handoff with deferred live checks preserves the business gap.
Acceptance reconciles this package and requests exact supplementary
proof through the original test owner; repairs keep the continuous Worker.

## STANDARD references and execution

All remaining sections apply only when `deliveryMode` is STANDARD.
- [Initiative Contract](../references/initiative-contract.md)
- [AIDLC Stage Contract](../references/aidlc-stage-contract.md)
- [Test Governance](../references/test-governance.md)
- [Capability Contract](../references/capability-contract.md)
- [跨仓研发文档同步](../references/management-documentation.md)
- [Stage Result](../templates/stage-result.md)
- [Human Decision](../templates/decision.md)
- [Execution Checkpoint](../templates/checkpoint.md)

Apply the shared [Initiative Contract](../references/initiative-contract.md)
decision and re-authorization boundary before routing any drift. It is the
source for distinguishing semantic authorization changes from implementation
detail, task-file refinement, worker handoff, and recovery evidence.

## 必要输入与精确授权
- 明确的 `unitRefs` 已通过 Review，且对应 Execution Packages 可生成。
- `development-authorization.outcome: approved`。
- `unitRefs`、`planRef`、`testGovernanceRef`、`testChangeSetRef`、approved revision、`approvedScope`、允许路径。
- `checkpointCommits: allowed | forbidden` 且 `push: forbidden`；`forbidden` 允许范围内开发与验证，禁止创建 checkpoint commits。

## Canonical Worktree Fail-Closed 检查
核对当前 `repoRoot`、`worktreePath`、`branch`、`baseRef`、checkpoint commits 与 WIP 的归属和授权依据。发现偏移时先按 [Initiative Contract 的决定与重授权边界](../references/initiative-contract.md#决定与重授权边界) 比较原批准、当前差量与恢复证据；暂停依赖该绑定的写入，不覆盖其他 owner 的工作。

已获准的 checkpoint、范围内实现细化及会话恢复，经核对归属、范围和可观察语义不变后沿用原授权，在 Stage Result 记录差异与恢复依据。身份或归属未知、越出 `approvedScope`、受保护输入不匹配时保持 `BLOCKED`；禁止自动改绑 `planRef` 或改写原决定。实质目标、验收或权限变化沿原 Review/Human 决策处理。

局部阻塞只停止受影响 Unit 及其依赖；独立、已授权且依赖就绪的 Unit 可继续。全局授权失效时所有 Unit 停止。既有安全校验、required checks 与人工验收保持。

## Continuous worker, scope change, and recovery

Keep one `executionOwner` and `workerSessionRef` for the authorized Unit until
the stage handoff. Record authorized-scope or decision-owner changes in
`scopeChangeRefs`; a Worker/session handoff for the same scope is recovery
metadata and does not require a new user decision. A semantic change to the
scope or decision fact follows the shared Initiative Contract. A
commit/ref/revision change is first compared under that contract; mechanical
formatting does not invalidate semantic authorization, and an exact `planRef`
never auto-rebinds. An in-scope
implementation or test-structure defect keeps the same owner and authorization
while its recovery evidence is appended.

Stage Result is the canonical handoff for implementation, test, and recovery
status. Checkpoint carries execution-specific WIP and external-process state;
Stage Result carries the recovery navigation. Stage Result binds the current
`planRef`, `gitRef`, expected head, preserved WIP, `managementIssueRef`,
`latestCommentCursor`, `planRevision`, owners, actual result refs, unresolved
items, and one next action through the existing template fields. Mark
implementation, test, and unrun results independently; an implementation
result never implies acceptance or release.

Before continuing after a source or framework version drift, compare the
original decision refs, approved revision, plan/map refs, and current code
facts. Preserve the valid authorization when scope and observable behavior are
unchanged; route changed scope, ownership, or behavior to Plan/Review for a new
decision. Record the comparison and result ref in Stage Result.

`approvedScope.allowedPaths` is the Unit permission envelope. The current
Domain Map task `paths` and the actual changed-file list refine work inside that
envelope and belong in the task/checkpoint/Stage Result evidence. Check both
boundaries; a task list cannot grant a path outside `allowedPaths`. A local Unit
failure blocks that Unit and its dependency chain while independent authorized
ready Units continue. A globally invalid authorization stops all Units.

## Old path retirement and architecture sync

When a change replaces existing behavior, the same owner checks callers, dynamic
registration, configuration, tests, docs and external contracts before deciding what
to remove. Delete paths with no consumer. Keep a path only with the real
dependency, owner and exit condition recorded in Stage Result. A code search
that finds no caller does not prove a dynamic registration or external consumer
is gone.

Sync architecture when the change alters responsibilities, public interfaces,
dependency direction, a source of truth, or a compatibility strategy. Cite the
accepted decision and update the baseline where it is owned; durable product
decisions route by [`.agents/notes/README.md`](../../../notes/README.md). Frozen
documents stay read-only. Otherwise record `NOT_APPLICABLE` with the one-line
reason.

## Capability 表

| Requirement | Skill ref | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | `governed_aidlc_preflight.py` | 推进实现前 | AIDLC refs 和授权有效 | 返回 Review | 1 | `BLOCKED` |
| `required` | `governed_aidlc_verify.py` | 授权Unit验证交接前/相关返工完成后 | 当前授权、Execution Packages、允许命令与所需执行前置有效 | 保留首次失败，交相关owner恢复；结构-only保持BLOCKED | 2 | `BLOCKED` |
| `conditional` | `business-flow-test` | 已选择业务/API/Browser验证 | 原Intent、候选、权限、执行面与结果归属清楚 | 交原准备/测试owner恢复，缺口保留 | 1 | `BLOCKED` |
| `conditional` | `code-smell-detector` | 结构重构、可维护性调查或发现具体结构问题时 | 文件可读 | 坏味道检查表 | 1 | `BLOCKED` |
| `required` | 领域 Skill | 进入实现前 | 位于 Skill 矩阵 | 返回 Review | 1 | `BLOCKED` |
| `conditional` | `mattpocock::tdd` | 任务或适用项目规则明确要求 TDD（STANDARD 路由） | `planRef`、`testGovernanceRef`、`approvedScope` 与目标 Seam 清晰 | 使用仓库原生测试循环 | 1 | `BLOCKED` |
| `conditional` | `mattpocock::diagnosing-bugs` | 失败分类为 `BUSINESS_REGRESSION/TEST_DEFECT/ENVIRONMENT_DEFECT/FLAKY/UNKNOWN` | 症状证据、允许路径与验证命令可用 | 保留失败分类与恢复条件 | 1 | `NEEDS_CONTEXT` |
| `conditional` | `pi-agent-cli` | 前端实现默认执行器；其他任务按明确选择 | 有界任务、工具、认证与模型可用 | 返回 Root，按 Frontend Execution 判断恢复或升级 | 1 | `BLOCKED` |

## 命令式执行步骤
1. 校验授权、`planRef`、canonical worktree、Git 状态，并登记连续 Worker 的 `executionOwner` 与 `workerSessionRef`。
2. 读取 Requirements、Workflow Plan、授权 Units、Contract/Acceptance refs 与 Plan 记录的修改必要性三问；新事实改变结论时在 Stage Result 记录修正，不为无消费者的新抽象或扩展点继续实现。三问缺失时由 Develop 按当前证据补记并继续；仅当结论改变已批准范围或可观察行为时回 Plan/Review。
3. 通过 `testGovernanceRef` 与 `testChangeSetRef` 读取已授权的 revision、Test Intent 和 Test Change Set，执行授权的 Test Asset Action；仅当任务或适用项目规则明确要求 TDD 时，用 `mattpocock::tdd` 在已确认的 Seam 上执行行为级红绿循环。缺陷修复先按原输入复现，修复后同场景复验。
4. 运行 AIDLC Delivery Gates preflight，只消费授权 Unit 对应的 Execution Packages，并按最小完整行为实现。配置导致的不可达先核对实际地址、路由与部署配置；只修必要配置，不新增兼容接口。
5. 开发循环验证 `FOCUSED`；交接前验证 `CHANGE_AFFECTED`；满足 Full 触发条件时升级 `FULL` 并记录 `escalationReason`。
6. 测试失败后先分类；满足条件时用 `mattpocock::diagnosing-bugs` 建立可复现反馈循环，所有探针与修复保持在 `approvedScope` 内。
7. 分发外部 executor 有界任务时，包含 scope、允许路径、验证命令与停止条件；记录 `workerSessionRef`、外部 owner、`externalExecution` 状态、结果 ref 与恢复动作。
8. 获 checkpoint commit 授权时，核对 `git diff --cached --name-status` 中每个暂存路径与对应 Unit 的 `allowedPaths`、Test Asset Action；重命名同时核对旧、新路径。范围匹配使用执行器现有 glob 语义，任务清单单独核对。只提交本任务确认的文件；越界时保留 WIP 并停止提交。禁止 push。
9. 交接前核对包内命令与所选场景，明确执行归属；执行既有`governed_aidlc_verify.py`验证授权Unit的当前依赖闭包与命令，并通过`business-flow-test`完成其余已选业务/API/Browser证据。包已实际执行的同候选场景结果可由测试能力消费，避免手工重复主场景。先核对实际入口、参数及每条命令的所需授权/前置，保留无关失败下独立诊断的原条件；验证回执包含`success`、`selected_success`与未选Units。结构-only、不匹配或缺少必需结果均不具备完整验收条件。
9a. 将实际命令、结果、当前候选、run/context、selected/run/unrun与恢复条件生成Test Selection Result，并关联执行报告。受保护命令或范围语义变更先回Review；保持E2E原授权及延后状态。
10. 记录 `feedbackDurationMs`、`selection`、`testAssetDelta`，范围升级时记录 `escalationReason`，发生重试时记录 `retryCount`。
11. 将 Capability result refs、证据、命令、commit 和 checkpoint 记录至 `.gos/`。分别登记实现、测试、未运行、阻塞和恢复结果；在写 Stage Result 前检查管理 Issue 当前方案、必要 Comment、长期知识和设计引用，回读 `managementIssueRef` 与 `latestCommentCursor`，并记录所有适用同步对象的状态与 retry。

## Test Governance 责任与失败分类
- 消费 `testGovernanceRef`，仅执行授权 Test Asset Action。覆盖完成后停止继续生成。
- 失败分类：
  - `BUSINESS_REGRESSION`: 修复 Implementation。
  - `TEST_DEFECT`: 修复测试结构。
  - `EXPECTATION_OBSOLETE`: 需获准 `basisRef`，并产生 `expectationDelta`。
  - `CONTRACT_MISMATCH`: 返回 Contract/Review。
  - `ENVIRONMENT_DEFECT`: 记录复现环境与恢复条件。
  - `FLAKY`: 记录隔离与重试证据，不改业务预期。
  - `UNKNOWN`: 返回 `NEEDS_CONTEXT`。
- 必须记录 `selected`、`run`、`unrun` 和 `testAssetDelta`。
- Acceptance 登记的授权内 Implementation 或测试结构缺陷沿用原授权返工；授权边界判定统一按 Initiative Contract 执行，Develop 记录对应的 Test Selection Result、scopeChangeRefs 和恢复证据。

## Stage Result / Decision / Checkpoint
| Stage result | 判定内容 | 后续 |
| --- | --- | --- |
| `DONE` | 范围完成且所需验证包就绪 | 推荐 `rd-harness-accept-change` |
| `DONE_WITH_CONCERNS` | 所需验证包就绪，仅非阻断concern及明确延后项 | 推荐 `rd-harness-accept-change` |
| `BLOCKED` | 授权或环境阻塞 | 保存 checkpoint |

## 人工 Checkpoint、停止条件与评测不变量
- **人工 Checkpoint**: 无（由后续阶段提供）。
- **停止条件**:
  - 发现 scope 超出或需实质变化。
  - 暂存文件超界或测试未通过。
  - 未授权的 Test Asset Action。
- **评测不变量**:
  - Checkpoint commits 严格受限，禁止 push。
  - 测试变化（`ADD`/`MODIFY`等）可追溯到 `testGovernanceRef`。
  - 外派任务为严格有界任务。
- 每次交接保留唯一 Worker、当前授权版本、Git/WIP、失败分类、恢复命令、责任人和下一动作；Acceptance（触发时含独立 Review）读取同一结果引用后再推进。
- `reviewerOwner` 在交接前明确；外部执行状态为 `UNKNOWN` 时保留 `BLOCKED` 或 `NEEDS_CONTEXT`，直到负责人和停止/恢复证据可读。

## Main Flow progress (applicable STANDARD only)

Resolve foundation commands from the actual loaded Skill directory and verify the script exists before emitting or executing a command. Copy the interpreter and arguments from the verified script/Skill entrypoint; check its help or parser when uncertain. Preserve the complete generator patch inventory in scope review; a configuration option changes that inventory only when its documented behavior or dry-run evidence proves it.

For an authorized plan adopting [Domain Delivery Map](../references/domain-delivery-map.md),
validate the exact flow/Unit/domain binding with `--require-domains` and use its
task IDs as the TODO view. Select dependency-ready work and finish a cohesive
domain block: foundation, backend behavior/persistence/Interface, applicable
frontend feature/page, then seam verification. Record a completion, dependency
or blocker before switching blocks; independent authorized ready work may proceed.

Invoke planned `coffee.abp.new_ddd_module` for new backend Modules and
`crud-dual-template-governor` for Backoffice CRUD foundation. Inspect generator
patch paths before execution; any scope escape returns to Review. Consume the
accepted UI/Contract for Touch and non-CRUD surfaces. Scaffold/build success is
SCAFFOLD_READY; continue business implementation and evidence before DONE.

Record task/domain/Unit/step IDs, bound map hash, state, evidence, selected/run/
unrun checks and recovery in the existing checkpoint/result, outside planning
inputs. Integrate provider/consumer seams as dependencies become ready, then
verify the complete main flow and recovery paths. Scope/ownership/task changes
return to the owning stage and Review; ordinary authorized fixes continue.
Runtime, migration application and Browser/E2E retain their explicit permissions.
Before an authorized startup or migration, consume
[Runtime and staged migrations](../release-change/SKILL.md#runtime-and-staged-migrations)
within the current Develop stage. Check the actual artifact, retry behavior,
service selection and startup side effects before execution; record the command,
preconditions and runtime readback in the existing Stage Result.

Consume the exact flow/map referenced by the authorized plan under [Main Flow Contract](../references/main-flow-contract.md). Attach step IDs and result evidence to progress and handoff; mark partial, blocked and unrun paths explicitly. A completed code task alone does not complete a flow step. Preserve technical scheduling dependencies. Changes to observable behavior, source semantics or authorized scope return to the owning stage and Plan/Review; ordinary in-scope fixes use existing authorization rules. LIGHT remains governed by its existing bounded-change record.

For new or changed settings, implement [设置页分组与间距](../../../../docs2/handbook/standards/frontend-standards.md#设置页分组与间距) with the existing group and layout container. Preserve the approved save boundary, permissions and draft when toggling the panel.

## Generated execution artifacts

Before copying sources or generating metrics, prompts, logs or mutation workspaces, bind the existing Initiative/run and use `.gos/runs/rd/<initiative>/<run>/`; standalone checks retain `test-reports/<area>/<run>/`. Run `node scripts/verify-artifact-hygiene.mjs --raw-dir <workspace> --formal-dir <governance-directory>` before the producer. The check creates nothing. Keep formal Stage Result/review/checkpoint records Git-visible and reference raw outputs by repository-relative paths. Previously classified ignored roots remain valid for explicit recovery; do not move old evidence or rewrite approvals to satisfy the new layout.

Before handoff, run `node scripts/verify-artifact-hygiene.mjs --scope .gos/rd/initiatives/<initiative>` and, when used, the same command scoped to `.gos/rd/aidlc-docs/initiatives/<initiative>`. This checks owned staged, unstaged and untracked artifacts. Pre-commit checks staged paths only; CI checks the MR base-to-HEAD changes. Keep unrelated shared WIP outside the handoff scope. Fix the producer output root on failure and preserve originals; artifact checks do not replace product verification or grant cleanup permission. Policy: `docs2/handbook/standards/repository-artifact-hygiene.md#rd-harness-工件管理`.

## Permission changes

Test each deciding service’s real definition registration and side. For a menu binding run the Administration template/permission regression and retain business API allow/deny coverage. See [consumer and menu checks](../../../../docs2/handbook/standards/backoffice-permission-menu-chain.md#p1-check-the-consumer-before-the-grant).
