# 05 项目管理与本地迭代

本专题严格区分三层不同形态，避免把本仓研发脚本误当成已上线的桌面产品功能：
1. **本仓现行研发治理工具（已落地 `scripts/pm/`）**：服务 Workloom 仓库自身开发的命令行流水线（`pnpm pm:scan/check/status/roadmap/new/gh`），基于 [ADR 0021](../decisions/0021-arch-driven-local-pm.md) 与 [ADR 0030](../decisions/0030-retire-pm-timestamp-drift.md)。
2. **M1.8 · 自主编排交付**：从原线程给出目标即可，不依赖 PM 插件（M1.8 主体能力已交付，长路径实机终审承接至 [A2](../milestones/A2.md)，见 [M1.8 F6](../milestones/M1.8.md#f6-plan-dispatch--自主编排与协作交付实机验收)）。
3. **Later Workbench 目标 · 产品化 PM 插件与工作台**：面向被接入项目的可选插件、目标清单与待我处理（Blocked/Review）、PR 只读视图与外部适配器（见 [Later-Workbench](../milestones/Later-Workbench.md)，尚未实现）。

[返回总览](README.md) · [ADR 0021 本地项目管理](../decisions/0021-arch-driven-local-pm.md)。

## 三层边界总览

| 层级 | 现行状态 | 消费者与入口 | 唯一真相与非目标 |
| --- | --- | --- | --- |
| **1. 本仓研发工具（`scripts/pm/`）** | **已落地（仅仓内研发 CLI）** | 开发者与研发 Agent：`pnpm pm:scan`、`pnpm pm:check --scan`、`pnpm pm:status`、`pnpm pm:roadmap`、`pnpm pm:new`、`pnpm pm:gh` | 本地 `docs/milestones/` + `docs/work/` 为唯一真源；`ROADMAP.md` 为确定性快照（切片不手改）；`pnpm pm:gh` 仅单向镜像 GitHub，不双向同步 |
| **2. M1.8 自主编排** | **M1.8 主体已交付（长路径人工终审承接 A2）** | [原线程](03-workbench-and-tools.md#从原线程派发开发)用户与父 Agent | 可直接交付或引用计划、文件、工作项；不要求先开 PM 插件或建外部 Issue |
| **3. Later PM 插件与工作台** | **Later Workbench 目标（尚未实现）** | 启用项目管理插件后的 Workloom 桌面工作台与 Host | 按 [ADR 0004](../decisions/0004-optional-plugin-composition.md) 可选装配；Host 订阅 `pm-scan --watch` JSONL 流渲染面板，不另建第二套任务主库 |

## 本仓现行工具：`scripts/pm/` 与 `pnpm pm:gh`

Workloom 本仓自身采用 Arch-PM 契约（`scripts/pm/`），用于离线校验里程碑、Feature、工作项与架构锚点：

- **本地管道**：`pnpm pm:scan` 按稳定顺序输出 JSONL（架构锚点、里程碑、Feature、工作项）；`pnpm pm:check` 校验锚点存在性、状态合法性、验收标准与证据完整性（[ADR 0030](../decisions/0030-retire-pm-timestamp-drift.md) 已取消按提交时间报架构漂移）；`pnpm pm:status` 现算实时进度；`pnpm pm:roadmap` 刷新确定性战略快照 `ROADMAP.md`（合入后同步，切片内不手改）。
- **`pnpm pm:gh` 单向镜像边界**：
  - `pm:gh sync` 通过 `gh` 将本地工作项与里程碑单向镜像至 GitHub，首次按隐藏 `arch-pm-id` 查重并仅回填一次 `ref:`，保留非托管正文与评论；远端状态分歧时报告并跳过，不反向改写本地验收结论。
  - `pm:gh import <N>` 将网页提单一次性纳入本地；`pm:gh enrich` 仅在视图流叠加 PR/评审/CI 信息，不写回本地文件。
  - 以上脚本服务本仓研发管理，**不代表 Workloom 桌面端已内置 PM 看板或 GitHub 同步 UI**。

## 从计划派发开发

*（M1.8 F6 保留标识 `plan-dispatch`，是交付场景，不是新模块。）*

[原线程](03-workbench-and-tools.md#从原线程派发开发)既能直接处理无 Plan 的任务，也能引用对话计划、文件或已有工作项。父 Agent 依据用户授权和项目规则决定是否拆分、并行、建立 Plan、关联 Issue、隔离工作树和安排复核。Host 不新增计划工具、任务图或调度器。

**确认方案不授权实施。** 用真实研发任务验证以下过程，允许[共享底稿](09-collaboration.md#共享工作底稿)为空：

1. **保留原目标**：记录来源、已读版本、最新决定、验收条件与排除项。独立工作树无法读取父目录未提交文件时，显式提供授权摘录及出处或提示补齐；来源发生实质变化只复核受影响切片。
2. **按责任派发**：主线程先落实共享契约，再按同一基线将可独立交付的切片（目标、范围、依赖、验收条件与必要材料）交由成员执行，不复制整段聊天；引用已有 Issue 的子任务不建第二个责任线程，也不逐条镜像成本地 Issue。
3. **处理变化与部分失败**：按来源和派发意图去重（有工作项时关联其身份），与各子任务 `requestKey` 分开；派发回执丢失先在原父线程[按原键查账](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取)，未命中不排除在途，部分失败仅修正并重试未受理切片，重连不重复启动已受理任务；返工回原成员，独立复核用新上下文，主线程集成验证，子任务返回不自动勾选验收。

## 本地台账与执行记录各有真相

*（本仓已按此契约执行；产品侧 Host 集成归 Later Workbench）*

- **Git 台账保存项目事实**：`docs/architecture/` 维护意图与稳定锚点，`docs/milestones/<code>.md` 维护里程碑与 Feature 口径，`docs/work/<slug>.md` 维护可独立交付工作项的验收标准、Tasks、状态与证据（文件名即 ID，终生不随状态移动）。
- **Host 保存过程事实**：Thread、Run/Attempt、Worktree 隔离、权限、检查点、日志与 `EvidenceRef` 留在 `host-state.db` 与运行记录，不写入 Git 台账。Git 不提供跨 Host 调度锁。
- **完成与验收分离**：Checklist 勾选仅表示步骤完成；Run 结束、PR 合入或 CI 变绿均不能替代合同约定的独立验真或人工业务验收（[INV-05](README.md#全局架构公理architectural-invariants)）。

## Later Workbench：产品化 PM 插件与工作台

*（以下均为 [Later-Workbench](../milestones/Later-Workbench.md) 目标架构，尚未实现）*

### Host 通过能力调用适配器

项目可不配置任何外部来源；配置外部来源（GitHub、自有系统或通过 CLI 接入的 Backlog.md）时由 Host 按适配器实际能力读取与受控回写，前端与 Agent 不直连外部服务。Thread 保留连接标识、来源范围与稳定 ID；更换默认来源不重绑历史 Thread；外部写入结果未知时先对账，不盲目重试。

### Thread 内轻量 Checklist

无论是否启用外部来源，单个 Thread 可维护由 Host 持久化的轻量执行 Checklist，仅表达当前会话拆分步骤，不复制或镜像工作项合同，全勾选不等于 Dev 完成或业务验收。

### 工作依赖与就绪判断

归属回答“属于哪个 Feature”，依赖回答“这一步还缺什么”。仅在确有跨项前置成果时记录依赖与满足条件；推荐顺序不阻塞执行：
- 必要前提均满足 → 显示可推进及依据（执行前另验权限、环境与写互斥）；
- 必要成果缺失、撤回或失效 → 标明阻塞源与解除条件，独立部分仍可推进；
- 来源离线、引用失效或依赖成环 → 标待核实与环路，不把未知当就绪，也不自动删边。

### 目标清单与待我处理

启用 PM 插件后，以「左侧待派发（按里程碑 → Feature 汇总 Issue）+ 右侧待我处理（Blocked 待决策 / Review 待验收）」为核心，不复刻 Jira 式复杂看板与工时系统（视觉与卡片契约见 [DESIGN.md §5.1](../../ui-design/DESIGN.md#51-项目与待办agent-first--左右-master-action-分栏) 与 [§6.3](../../ui-design/DESIGN.md#63-阻塞级审批卡决策卡与验收证据卡30-秒拍板协议)）。派发先重读来源与授权并按 `commandId` 去重，默认新建独立 Worktree 或受控复用槽位。

#### 待我决策与待我验收

- **待我决策（Blocked）**：呈现[结构化决策卡片](02-runtime-and-providers.md#结构化决策卡片)与危险动作权限请求；批量处理仍逐项核验当前基线与权限，过期不放行，不合并为通用授权。
- **待我验收（Review）**：聚合[测试与验收视图](03-workbench-and-tools.md#测试与验收视图)的候选、`EvidenceRef`、测试配置 Diff 与[业务规则变更 Diff](07-knowledge-memory.md#业务规则变更-diff-随任务验收)；缺失或失效证据不得标通过；人的验收结果写回原记录，不自动合并、发布或关单。

#### Feature 与里程碑验收

所有所属 Issue 完成仅说明切片交齐（当前 `scripts/pm/project.mts` 仅统计工作项完成度）。目标整体验收须选定同一集成版本的 `CandidateRef`，逐项核对端到端条件与证据并在原里程碑记录结论；里程碑另按整体价值目标实机验收并冻结为 `shipped`。

### 外部反馈与返工

PR 一级视图按需只读拉取并缓存，浏览不创建 Thread、不合并、不回写。外部 CI/评审/冲突反馈按来源连接、仓库、PR 与修订标识去重并关联原候选与责任线程：旧版本反馈不直接判当前版本失败，查询失败不代表问题已解决；仅在用户或已授权策略要求跟进时才交给责任线程，且反馈本身不授予写、推、合或发布权限。

## 实施验收

*（以下为 Later Workbench PM 插件实施时的目标验收要点，不代表已实现）*

1. 启用插件后消费 `pm-scan --watch` JSONL，工作项改动即时反映且不建第二任务主库；关闭插件后普通对话与文件读写照常可用。
2. 离线维护本地台账并派发 Thread，双击/重连不重复启动；改名、同 ID 冲突或切分支提示歧义而不静默重绑。
3. 外部来源单向同步幂等保留非托管正文与评论；停用或换源后旧 Thread 不向新源错写；写入结果未知先对账。
4. 待我处理集中处理多笔 Blocked/Review 时逐项复核基线与权限；缺失、失效证据或删除断言均阻断通过；人工验收不自动关闭/合并/发布。
5. 跨项依赖、集成版本 Feature 验收与外部 PR 反馈均能准确区分就绪/阻塞/未知，旧版反馈不误判新候选。
