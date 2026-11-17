---
name: rd-harness-release-change
description: Execute the release-change stage of the AI-native RD Harness to finalize commit and deploy.
---

# rd-harness-release-change

This skill executes the release-change stage of the RD Harness. It coordinates archiving, committing, MR creation, deployment, and canary verification.

## Shared References
- [Initiative Contract](../references/initiative-contract.md)
- [AIDLC Stage Contract](../references/aidlc-stage-contract.md)
- [Test Governance](../references/test-governance.md)
- [Capability Contract](../references/capability-contract.md)
- [跨仓研发文档同步](../references/management-documentation.md)
- [RD Harness Command Index](../references/command-index.md)
- [Stage Result](../templates/stage-result.md)
- [Human Decision](../templates/decision.md)
- [Execution Checkpoint](../templates/checkpoint.md)

## 必要输入与精确授权
- `human-acceptance.outcome: approved`。
- `release-authorization`（由 Human owner 对 Initiative、`unitRefs`、source、target 分支记录）。
- Acceptance `DONE` 只表示约定范围必需证据齐备；`DONE` 单独、缺少 `human-acceptance` 或缺少 `release-authorization` 均拒绝推进。
- 当前范围必需验证通过，阶段 Required checks 满足。
- Acceptance 已核对 `retiredPaths`/`architectureSync` 结论（LIGHT 为同一简短记录）；Release 只消费该结论，不重复制作材料。
- 实现、测试、验收证据 refs，包含最新 `uiRef`。
- `requirementsRef`、`workflowPlanRef`、`unitRefs`、`auditRef` 与 `stateRef` 仍有效。

## Canonical Worktree Fail-Closed 检查
检查 branch、remote、diff、secret，确保符合 `release-authorization` 约束，任一异常则 `BLOCKED` 等待人工干预。

## Release handoff and recovery

For frontend delivery, consume the execution evidence referenced by Acceptance under [Frontend Execution](../references/frontend-execution.md). Confirm the implementation writer is stopped before archive or Git writes; `CONFIRMED_RUNNING` or `UNKNOWN` blocks those actions until the owner resolves the process state. Keep the external conversation/worktree and recovery refs available for a return to Develop. Release execution uses its own authorization and does not resume the implementation agent as a release executor.

Release consumes the Acceptance result (independent review when the [shared trigger](../references/task-coordination.md#independent-review-trigger) applies)
and the exact
`release-authorization`. Record implementation, test, business-acceptance, and
release status separately in Stage Result, each linked to its source ref and
owner. The authorization binds Initiative, `unitRefs`, source, target, commit
and deployment scope; drift in any binding pauses the stage and routes to
Acceptance/Review for a fresh decision.

Read `resultContractVersion` and interpret it per [Initiative Contract](../references/initiative-contract.md#stage-result-contract-version). A historical `DONE` keeps its original meaning and does not by itself prove current-candidate evidence.

Keep the Release Stage Result as the recovery navigation for the management
Issue, latest comment cursor, plan revision, Git/WIP, release owner, canary
result, actual result refs, unresolved items, and next action. Checkpoint
records only active execution or external-process state. Before release, compare
source/framework version drift with the original Acceptance and authorization
refs; preserve valid authorization when scope and observable behavior are
unchanged, and route changed scope or behavior to Acceptance/Review. A failed
push, MR, deploy, or canary keeps the release status `BLOCKED` with the exact
recovery command and owner; implementation and business-acceptance statuses
retain their recorded values.

## Runtime and staged migrations

Apply these checks when the authorized task includes runtime preparation or
migration, including development environments. Consume that task's exact
runtime/data authorization. Reading this subsection during Develop/Acceptance
keeps that stage and its authorization; formal Release prerequisites apply
only when entering Release.

- Resolve startup side effects from the actual Host and control-plane source:
  pending migrations, seed writes, service dependencies, machine credentials
  and the transaction commit required before another service can read them.
  Record skipped test-host paths as runtime prerequisites under Test Governance.
- For a staged rollout, identify the source revision, actual image or published
  artifact, included migration endpoints and startup command. Verify that normal
  startup **and automatic retries** preserve that artifact and service selection.
  If the tool can rebuild the complete checkout, rotate to an unprepared image
  or stop a wider service set, block that operation until an authorized bounded
  path is available. Do not infer artifact reuse from a successful build or tag.
- Before an authorized database write, confirm the exact target, migration
  history tables and backup/recovery requirements. Archive readability and an
  exercised restore are separate evidence. Apply destructive stages only after
  their approved runtime/readback prerequisites pass.
- After startup, read back the actual container image identity, migration
  history and service health separately. A `started` result proves only command
  progress. Collect failure logs before a retry or stop removes containers.
- If execution deviates, stop affected operations through a verified bounded
  command, inspect durable database state, retain the incident and seek the
  decision required for recovery. A later continuation decision governs future
  work; the failed sequence keeps its original verdict.

## Capability 表

| Requirement | Skill ref / tool | activateWhen | preflight | fallback | attemptLimit | onExhausted |
| --- | --- | --- | --- | --- | --- | --- |
| `required` | AIDLC artifact contract validator | 收到 release authorization 后 | Initiative refs 与验收 refs 完整 | 保留错误并返回 Acceptance | 1 | `BLOCKED` |
| `required` | `git-commit-pr-writer` | 归档验证后准备 MR 时 | diff 与摘要可读 | 按模板人工编写 | 1 | `BLOCKED` |
| `required` | Git | stage, commit, push 时 | worktree、secret 检查通过 | 保留命令等待恢复 | 1 | `BLOCKED` |
| `required` | GitLab New MR URL | push 成功交接 MR 时 | source/target 明确 | 提供复制 URL 和 body | 1 | `BLOCKED` |
| `conditional` | `gstack-canary` | Human owner 返回 refs 后 | 部署 ref 明确 | 手工 checklist | 1 | `BLOCKED` |
| `conditional` | `gstack-ship`/`gstack-land-and-deploy` | 平台适配且 Human 明确选择 | 支持当前部署合同 | 使用显式 Release 顺序 | 1 | `BLOCKED` |

## 命令式执行步骤

命令路径与参数以 [RD Harness Command Index](../references/command-index.md) 为准；以下顺序绑定 `release-authorization`：

1. 用 `validate_aidlc_artifact_contract.py --repo-root .` 验证 AIDLC Initiative、授权 `unitRefs`、Delivery Gates evidence 和最终 diff。
2. 用 `git status --short --branch`、`git diff --check` 和 `git diff --name-only` 回读 worktree、secret、branch 与允许路径。
3. 验证当前 AIDLC archive manifest 与 refs 可解析。
4. 调用 `git-commit-pr-writer` 生成 MR 文本，然后执行 `git add <authorized-paths>` 和 `git commit -m "<conventional-commit-message>"`。
5. 执行 `git push origin <source-branch>`，再执行 `glab mr create --source-branch <source-branch> --target-branch <target-branch> --title "<title>" --description-file <mr-description.md>`，将 MR 合并与发布控制权交接给 Human。
6. Human 合并部署后，执行 canonical `gstack-canary` 的 `/canary <deployed-url> --quick`，收集指标与状态。
7. 在写 Release Stage Result 前检查管理 Issue 当前方案、必要 Comment、长期知识和设计引用；回读管理 Issue 与最新评论游标；分别登记实现、测试、业务验收、发布和 canary 状态，记录所有适用同步对象的状态与 retry。

## Test Governance 责任与失败分类
- 确保最终 commit 和 MR 包含完整的实现和测试事实，并在归档中记录证据。
- 若 canary 检查出异常，则协助 Human owner 提供回滚信息与相关失败分类建议。

## Stage Result / Decision / Checkpoint
| Stage result | 判定内容 | 后续 |
| --- | --- | --- |
| `DONE` | Canary 收口完成 | 任务结束 |
| `BLOCKED` | Push、环境异常或 Canary 失败 | 人工界入 |

## 人工 Checkpoint、停止条件与评测不变量
- **人工 Checkpoint**:
  | checkpoint | Human 决定 | 后续 |
  | --- | --- | --- |
  | release authorization | 授权明确 Initiative、`unitRefs`、source 与 target | 开始验证和 Git 写入 |
  | archive warning | 接受 warning、补齐或停止 | 继续或返回 |
  | MR handoff | 审查、合并、发布 | 返回 MR/部署 refs |
  | canary result | 接受发布、回滚或继续观察 | 写入 release decision |
- **停止条件**:
  - `release-authorization` 缺失或不匹配。
  - `human-acceptance` 未 approved，或 Acceptance 仅为 `DONE` 而无人工批准。
  - Worktree 存在未预期脏状态或 secret 泄漏风险。
- **评测不变量**:
  - 必须遵循 `verify → conditional archive → commit → push → MR → human merge/deploy → canary` 顺序。
  - AIDLC archive manifest 与活动 refs 必须在 commit/push 之前通过验证。
  - GitLab MR 合并和部署必须保留人工边界，由 Human owner 执行。
  - Release 仅消费同一授权版本的 Acceptance 结果；每个失败路径保留 owner、恢复条件和下一动作。
