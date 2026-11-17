# Initiative Contract

## 阶段交接

| 阶段 | 主要输入 | 主要结果 | 下一人工决定 |
| --- | --- | --- | --- |
| PM `skeleton` | 目标、用户、问题、约束 | Outcome Metrics、Measurement Gap、Journey、Epic/Story skeleton、Slice Acceptance | 产品骨架是否可进入 UI |
| UI | 已接受的 PM skeleton | Git 固定的 OpenPencil `.fig`/preview、视觉/交互合同、状态矩阵及手动请求的 Stitch evidence | 设计基线是否接受 |
| Contract | 已接受的 PM skeleton 与 UI baseline | 每个 Delivery Slice 的 Contract Batch、版本化 Interface refs、Test Intent Matrix | 契约是否接受或触发架构裁决 |
| PM `materialized` | 已接受的 UI baseline 与 Contract Batch | 完整 Story 状态、权限、失败路径、验收与 trace | 产品资料是否可进入 Plan |
| Plan | 已接受的 PM/UI/Contract refs | `workflowPlanRef`、`unitRefs`、Test Change Set 与 `unit-plan-review-ready` | Unit 计划是否进入 Review |
| Review | AIDLC refs、Units 与代码库证据 | 已审 Units、Test Change Set、planning commit、绑定 commit hash 的开发授权请求 | 哪些 Units 获授权开发 |
| Develop | 已授权 Units 的 Execution Packages | 实现与交接前验证包：已选业务测试、执行报告、Test Selection Result；仅 `checkpointCommits: allowed` 时可含 checkpoint commits | 验证包是否具备 Acceptance 复核条件 |
| Acceptance | 实现、规格、风险及Develop已完成的当前验证包 | 经复核（触发时含独立审查）的 Test Selection Result、分层证据、返工项、验收包与 `human-acceptance` | approved / revise / stop |
| Release | 已接受 Initiative、`unitRefs`、Git diff 与 `release-authorization` | AIDLC archive/ref 验证、最终提交/push、GitLab MR 材料、canary 记录 | 人工合并与发布 |

Develop在交接前完成原生回归、适用的完整检查及已选业务验证；业务执行复用
[business-flow-test](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/business-flow-test/SKILL.md)。Acceptance 复核验证包（触发时含独立审查）；
缺必需证据回原测试owner补验，缺陷回Develop，语义变化回Plan/Review。
直接测试沿原Issue/功能卡独立使用该能力，LIGHT保留精简记录；不新增阶段枚举。

## Stage Result contract version

`rd-harness-stage-result/2` is the current semantics: `DONE` means the agreed scope's required evidence is present and reconciled; human acceptance and release authorization stay separate.

A Stage Result without the field keeps the earlier contract's meaning. Any other value, including an unknown or misspelled version, is `BLOCKED`/`NEEDS_CONTEXT`: preserve the record, report it to the producing stage, and do not interpret it under either contract until corrected.

An active task adopts v2 only after the original contract owner confirms and records the adoption point in its Stage Result. A substantive change to acceptance semantics uses the existing Human decision record. Earlier results and protected authorizations are not rewritten.

Independent review follows the trigger in [Task Coordination](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/task-coordination.md#independent-review-trigger).

## 事实所有权

决策检索与维护沿用产品 [适用决定恢复](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/workflows/github-issue-reference.md#%E9%80%82%E7%94%A8%E5%86%B3%E5%AE%9A%E6%81%A2%E5%A4%8D)。
阶段结果用现有 `decisionRefs` / Evidence 引用原记录及本阶段变化；复杂条款映射按需留在 Contract/Plan。
跨仓同步继续消费锁定的管理政策。

| 事实 | 权威载体 |
| --- | --- |
| 产品目标、Epic、Story、Journey | PM 结构化输入及其已校验生成视图 |
| 视觉与交互约定 | UI 交付文档、OpenPencil `uiRef`、手动请求的 Stitch refs |
| 接口与状态语义 | Contract 交付文档 |
| Requirements、Workflow Plan、Units 与工作流进度 | AIDLC Artifact Module |
| Agent 单次执行目标、范围与验证 | Delivery Gates Execution Package |
| 代码、diff、commit、责任追溯 | Git |
| 测试、runtime、E2E | 对应 evidence artifact |
| 阶段授权与人工验收 | `.gos` decisions |

## 统一状态

- Skill 完成状态：`DONE`、`DONE_WITH_CONCERNS`、`BLOCKED`、`NEEDS_CONTEXT`。
- Evidence 状态：`PASSED`、`FAILED`、`BLOCKED`、`NOT_RUN`、`NOT_APPLICABLE`、`NOT_AUTHORIZED`。
- Human decision：受控 `decisionType` + `outcome`，其中 `outcome` 为 `approved | revise | stop`。

每个结果同时记录 `stage`、`initiativeId`、`objectRefs`、`gitRef`、`timestamp`、`deliveredArtifacts`、`evidence`、`concerns` 和 `recommendedNextSkill`。

受控 `decisionType`：

| decisionType | 必要限定 | 作用 |
| --- | --- | --- |
| `pm-acceptance` | `mode: skeleton | materialized` | 接受对应 PM 模式的产物 |
| `ui-acceptance` | `uiRef` | 接受 Git 固定的 OpenPencil UI 基线及可选 Stitch evidence |
| `contract-acceptance` | `contractBatchRef` | 接受一个 Delivery Slice 的 Contract Batch |
| `unit-plan-review-ready` | `unitRefs`、`workflowPlanRef` | 记录 Unit 计划已具备 Review 条件 |
| `architecture-direction` | `trigger`、`approvedDirection` | 裁决 Contract 阶段的高影响架构方向 |
| `development-authorization` | `initiativeId`、`unitRefs`、`planRef`、`testGovernanceRef`、Test Governance revision、`testChangeSetRef`、approved revision、`approvedScope`、`checkpointCommits`、`push` | 授权指定 Units 的受约束开发与验证；仅 `checkpointCommits: allowed` 时允许 checkpoint commits |
| `human-acceptance` | `initiativeId`、`unitRefs`、`evidenceRefs` | 记录指定 Units 的最终人工验收 |
| `release-authorization` | `initiativeId`、`unitRefs`、`sourceBranch`、`targetBranch` | 授权最终提交和 push |

决策生产者和消费者遇到未知 `decisionType`、缺少必要限定或无法识别的 `outcome` 时返回 `BLOCKED`，并保留原始记录位置与修复要求。

## 授权边界

- Plan 只记录 `unit-plan-review-ready`；Review 根据工程修订形成唯一可执行的 `approvedScope`。
- Review 完成修订与校验后创建边界明确的 planning commit；Human owner 对该精确 commit hash、`testGovernanceRef`、`testChangeSetRef` 和 approved revision 记录 `development-authorization`。每个现有 `development-authorization` 都使用精确 `planRef` 绑定，绑定与当前文件不一致时不能自动重绑。纯 JSON 格式变化和批准范围内源代码变化沿用原授权；若进度误写了规划 revision/ref，Review 恢复受保护引用并把进度写入 Stage Result，不能改写旧 decision payload 或建立新的自动绑定。治理对象发生实质语义变化时才失效并重新授权。
- `development-authorization` 允许 Develop 在指定 Units 范围内开发与验证；仅 `checkpointCommits: allowed` 时允许创建 checkpoint commits，`forbidden` 禁止创建 checkpoint commits。每次获准提交前验证 `unitRefs`、`planRef`、治理 revision、`approvedScope`、允许路径、暂存文件和相关测试；Develop 保持当前分支且 `push: forbidden`。
- Acceptance 对指定 Units 记录 `human-acceptance`。
- Release 在 `human-acceptance: approved` 后取得独立 `release-authorization`，先验证 Initiative、`unitRefs` 与 archive manifest，再执行最终提交和 push。
- GitLab merge 与正式发布由 Human owner 操作；Release 可在收到 MR、merge 和 deployment refs 后继续 canary 与收口。

## 决定与重授权边界

Grilling 的最终方案和实质工程选择由 Human owner 确认。已确认前提与结果保持不变时，批准边界内的实现细化、任务级实际文件选择、Stage Result/WIP 更新、Worker 更换和会话恢复沿用现有决定；这些动作只更新现有任务清单、Stage Result 或恢复证据。

只有以下事实变化进入 Review 的重授权判定：产品目标或可观察语义、验收目标、权限/安全边界、Contract、Test Intent 的预期、Test Change Set 的资产动作或命令、Execution Lane、E2E 准入、`approvedScope`、受保护输入或其值。Review 可以基于当前证据确认授权仍然有效；确认实质变化后才生成新的用户决定和精确授权。

授权请求在候选校验和 planning commit 回读完成后一次给出完整 SHA、Unit、范围及测试动作。Human 已明确批准同一提交与范围时，先用 Git 将缩写唯一解析为完整 SHA，再记录原批准来源；可唯一解析且范围一致时沿用该确认。缩写有歧义、范围不明或提交不同才需要澄清。只读取证和批准范围内的候选修订使用已有任务授权；先形成具体可审阅增量，再请求实际需要的新决定。

`approvedScope.allowedPaths` 是 Unit 的权限外框。Domain Map 的 `tasks[].paths` 和实际文件清单是该外框内的执行细化，三者保持分别记录；任务细化不能扩大 `allowedPaths`，越界路径必须回 Review。机械 JSON 排序、空白或等价格式容错保持既有语义和 schema 约束；任意计划文本或命令变化都需要 Review 判定，不能自动视为已受理。当前执行器能力保持同一授权边界，能力未知时记录阻塞并等待恢复证据。受保护值的实际变化进入影响审查并交由对应 Human 决定。

Develop 的 `--unit <unitId>` 选择当前授权 Unit 子集并自动包含依赖闭包；依赖在同一轮重新验证，历史 PASS 不得放行当前依赖。selected Unit 的成功与整体 Stage Result 分开记录，未选择 Unit 记为 `NOT_RUN`，整体结果不能冒充未选择 Unit 已完成。历史 verification、triage、commands 继续归档到既有 runtime 的 `attempts/` 证据目录，证据不会成为新的状态源。当前消费者对受保护值和自由文本语义漂移保持严格阻断；已批准目录内的文件细化沿用原 `allowedPaths` 和 `planRef`。

## 局部失败与恢复

全局授权失效时所有 Unit 停止。局部 Unit 失败阻止该 Unit 及其依赖链；独立且已授权的依赖就绪 Unit 可以继续。恢复 Worker 先读取最新决定、确认工作树/WIP/进程状态，再执行一个当前授权内的步骤；scope、行为和授权语义保持不变时继续原授权，发生变化时回到 Review。恢复后的验证使用当前命令和当前结果；同候选且环境未变的完整结果可复用，历史 PASS 仅作来源证据。

环境或授权前置未变化时，保留阻塞原因、恢复责任人和恢复条件，等待实际变化后再执行。按宿主规则设置阻塞状态；状态存储自身失败时明确报告保存失败，请求宿主或用户停止自动续跑，停止重复写入和相同探针。Skill 无法保证宿主调度停止，恢复时仍需回读真实状态。
