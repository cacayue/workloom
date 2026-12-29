# ADR 0020：Unix 机制/策略分离的多 Agent 协作微内核、正交原语、SQLite 单账本与确定性信号边界

> 2026-12-15 由 [ADR 0031](0031-thread-work-context-and-continuity.md) 修订。网状信箱、停滞与预算告警留待讨论；独立聚焦卡、手改 `gate` 重签和 Delivery Hold 不再采用。共享底稿不负责投递。

> 当前分期和权限边界见 [ADR 0024](0024-general-subagent-delegation.md)。预设见 [ADR 0025](0025-agent-presets-and-plan-dispatch.md)。项目审查、运行隔离与终审分期见 [ADR 0026](0026-project-review-policy.md)。下文保留原决定，原只读阶段的限制不适用于整个 M1.7。 只读结算依据由 [ADR 0027](0027-delegation-readonly-enforcement.md) 修订。

日期：2026-12-03（初版）；2026-12-10（未实现期架构重构，保留决策编号与历史溯源）。  
状态：已接受的目标架构（尚未实现）。2026-12-12 由[ADR 0023](0023-minimal-readonly-delegation.md)修订委派结果通道与分期；原分期仅作决策历史。

本决定增补（amends）[ADR 0004](0004-optional-plugin-composition.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 与 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)，并严格对齐 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)（oRPC + Zod）、[ADR 0012](0012-desktop-verification-without-test-suite.md) / [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md)（Desktop 4A）与 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md)（Host 本地 MCP Server）。

> **2026-12-10 重构说明**：本决定初版（2026-12-03）曾为研发工作台设计带固定步骤状态机、2 次 `verifying` 回炉、三道执行期硬看门狗与三类强制高危拦截的专用编排器。结合外部文献与源码复盘（见 [2026-12-09 预研专题](../refs/2026-12-09-multi-agent-orchestration-principles/README.md)），在实现前按 **Unix 机制与策略分离（Mechanism, not Policy）** 完成瘦身与泛化：**放弃静态流程引擎、硬看门狗、角色/路径白名单与人工总额度，重塑为工作台无关的 4 组正交原语微内核**。当前完整协议、原语契约与 UI 交互边界由唯一架构正文 [09 多 Agent 协作编排底座](../architecture/09-orchestrator.md) 维护，本 ADR 仅记录长期架构边界、备选取舍与重议条件，不重复复述实现参数。

---

## 背景

[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 已落地单车道运行内核。在需要多模型协同（独立代码复核、运行态浏览器巡检、跨工作台接力）时，初版设计暴露出四项问题：

1. **流程引擎与硬看门狗对前沿模型构成束缚**：写死的步骤流转、固定 60s 超时或 25 Turns 上限易切碎长任务并推高成本，且难以适应开放式软件工程。
2. **绑定研发工作台，难以被 UI/UX 与项目管理工作台复用**（[ADR 0004](0004-optional-plugin-composition.md)）。
3. **主对话已放开权限时另设强制拦截易卡死流程**，但完全无边界又会引发嵌套派生爆炸、互 `@` 死循环、子成员私下互踢不收敛或连续失败空转。
4. **同工作区协作除代码写冲突外，还存在本地端口、临时数据目录与浏览器会话争用**，必须由 Host 为单次运行分配隔离资源（运行隔离，非操作系统级沙盒）。

---

## 核心架构边界（决定）

1. **Unix 机制/策略分离：去角色白名单，提供正交进程原语与可选预设别名**
   - Host 不建设静态 `Playbook` DAG、固定步骤状态机或角色白名单；普通单人对话遵循 `INV-02` 零挂载，须由用户或工作台显式启用协作后再暴露工具。
   - 产品选择未定时先呈现最小可判断产物（如同构 Story、截图或入口原型）请人拍板；已有标准明确时，以单循环为默认基线，模型与用户通过正交进程原语（`agent_spawn / agent_kill / agent_ps`）直接指定模型、读写权限、沙盒与指令，各工作台按 [ADR 0004](0004-optional-plugin-composition.md) 注册的 `Role / Crew` 仅作为省打字的**可选快捷预设（Shell Alias）**；能力不齐时直接返回明确前置错误码（`driver_not_registered / mcp_unavailable / scope_not_enforceable / artifact_unreadable / slot_or_depth_limit`），详述见 [09 协作底座 · 核心机制设计](../architecture/09-orchestrator.md#核心机制设计)。
2. **SQLite 单账本极简信箱、跨模型文本/文件通用介质与唯一交付责任**
   - 取消 `plan.md` 回写，也不建平行 `.ndjson` 文件总线；协作会话、成员、只追加消息表、游标与聚焦卡统一落 `host-state.db`（`INV-03`），复用 `ADR 0018` `thread_inputs` 投递短唤醒指针。
   - `msg_send / msg_read` 采用极简信封（`to / body / wake / refs / reply_to`），不把四格交接做成普通短消息的协议级必填校验；跨厂商接力一律以**纯文本 + 工作区文件路径**为通用介质，原生 `attempt` 指针不可作为跨厂商唯一依据。审查默认只传 `body + refs`；转移写责任需保留隐含决策时，`refs` 可按需引用 Host 导出的子线程 `thread_events` 区间文件。
   - **唤醒只看 `wake` 字段**：Host 只做三项确定性过滤（发给自己、`wake = false`、发给已终止成员的消息仅入账），其余定向 `wake = true` 消息合并为单次唤醒；`reply_to` 只作关联索引，Host 不跟踪“发起方是否仍在等待”的请求状态。
   - **待办 = `ack_cursor` 之后、通过过滤的 `wake = true` 消息**：回合正常结束隐式确认本回合最后一批，异常结束不隐式确认；成员回 `idle` 时原子复查同一游标，至多补发 1 次唤醒，仍未推进则只在抽屉标出未读待办。
   - **发起任务的主线程默认持有交付责任**；`msg_send` 委派工作或直连协作但不转移最终交付责任，具体流程见 [09 协作生命周期与消息游标流转](../architecture/09-orchestrator.md#协作生命周期与消息游标流转)。
3. **两步强制权限边界、物理资源护栏（去默认总额度、去暗改路由）与确定性 `SIGCHLD` 信号**
   - 子成员有效权限不超过 **父权限 ∩ 预设/角色权限 ∩ 本次委派范围**，由 Host 先算范围再映射目标 Provider 确实能强制执行的模式与工具（不可强制即返回 `scope_not_enforceable`，不借 `cwd` 或提示词假装隔离；写任务改派只读分析不冒充写完成）；已授权范围内透传不重复弹窗，不另建危险命令黑名单；知识文件物理删除继续遵守 [07-knowledge-memory.md](../architecture/07-knowledge-memory.md) 的显式确认规则。
   - **当前可强制档位只有 {只读, 整个 Worktree 可写}**：现行 `policy-resolver.ts` 只按 `RuntimeMode` 与 `hostCeiling` 判定、无目录级控制，按目录、文件或外部发布收窄的写委派一律返回 `scope_not_enforceable`；Provider 具备可强制的细粒度能力后再放开，协议不变。
   - 废弃固定 60s/25-Turn 硬看门狗、内核默认“总调用次数额度”及“按固定轮数劫持消息路由”；内核仅保留物理护机机制——**活跃并发槽位原子预留**与**可配置嵌套深度 `max_depth`（首版默认 `1`，改配置不改协议）**。用户可像 `ulimit` 一样可选配置耗时、token 或费用阈值（默认不设），越线时 Host 只向 UI 与根主线程发出确定性 `budget_exceeded` 信号，不强杀、不改路由；只按 Adapter 实际回报的读数判定。
   - 借鉴 T3 / Unix `SIGCHLD`：子成员发生确定性物理状态迁移（`completed / failed / interrupted / cancelled / blocked`）时立即向 UI 与父线程上报（问题被答完自动撤回过时唤醒）；停滞空转仅发纯观测告警不暗改路由；**单成员投递暂缓只看未决 `ask` / `gate` / 原生审批**，不按输入框草稿暂缓。
   - **`Meter` 人与模型共读、按需拉取**：UI 实时展示，模型需要时调 `agent_ps` 拉取；动态读数不注入稳定系统提示词前缀（遵守 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md)），也不为刷新读数唤醒模型；未回报的维度如实标“未知”。
4. **共享写租约、运行隔离、诚实 `Live Steer`、条件更新取消与务实跨驱动闭环**
   - 跨功能使用独立 Git Worktree，同 Worktree 内**根主线程、写权限子成员与 Host 写工具共用单写租约**，只读成员校验 `worktree_fingerprint`（严证场景用冻结副本）；并行写为写成员新建独立 Worktree，**合并回目标分支与冲突裁决归交付责任人（默认根主线程）**，Host 只提供指纹、diff 与冲突事实，不自动合并。
   - **运行隔离**指 Host 为单次运行分配的临时端口、临时数据源与独立无痕浏览器上下文，不是操作系统 `namespace` 或容器沙盒，不构成运行不可信代码的安全承诺；运行态只读巡检由被测服务直接绑定空闲临时端口，清理前先持久化交付证据（遵循 [ADR 0012](0012-desktop-verification-without-test-suite.md) 仅产 `EvidenceRef`）。
   - 抽屉内分开表达“可接手下一轮”与“此刻可插话”，诚实反馈 `Live Steer`（区分已受理与 `Runtime:SteerUnavailable`）；聚焦卡收敛为单次消费的 `ask` / `gate`（受限模式沿用单笔原生 `approve`）；父取消以 `host-state.db` 单库条件更新为唯一生效点，提交释放锁后再回收进程树与运行隔离资源，迟到回执降级 `disposed`。详述见 [09 核心机制设计](../architecture/09-orchestrator.md#核心机制设计)。
5. **原分期（2026-12-10，已由 [ADR 0023](0023-minimal-readonly-delegation.md) 修订）**
   - 协议字段一次定义、分期兑现：**M1.6 只读成员与确定性信号**（最小 Host 本地 MCP Server、只读 `agent_spawn` / `agent_ps` / `agent_kill`、槽位与 `max_depth`、`SIGCHLD`、条件更新取消、诚实错误码、按需 `Meter` 与可选 `budget_exceeded`）→ **M1.7 成员信箱与人类通道**（`msg_send` / `msg_read`、游标待办、`ask` 与未决请求暂缓、停滞告警、诚实 `Live Steer`）→ **M1.8 运行隔离与写权限协作**（隔离巡检、两档写权限、共享写租约、并行写合并归属、`gate` 交接）。各期范围以 [09 分阶段落地路线](../architecture/09-orchestrator.md#分阶段落地路线) 与 [里程碑记录](../milestones/) 为准。
   - 原定先做 Codex 编码 → Codex 新上下文只读复核，再做 Codex 编码 → Pi 只读复核。保留先同驱动后跨驱动的验证顺序，当前驱动与期次见[分阶段落地路线](../architecture/09-orchestrator.md#分阶段落地路线)。
   - 取消与迟到回执、`idle` 复查、唤醒合并等确定性并发语义难以靠人工观测覆盖，各期开工 Issue 显式申请核心包写测授权；Desktop 抽屉与聚焦卡仍走 4A 流程。

---

## 备选方案与取舍

1. **备选 A：保留初版“固定串行步骤机 + 2 次回炉 + 三道硬看门狗 + 强制三类红线拦截”**
   - 放弃原因：将模型短期局限固化为 Host 状态机负债；固定超时/轮次易切碎长任务；在已授权会话中重复弹窗易卡死闭环；且无法跨工作台复用。
2. **备选 B：引入声明式 DAG `Playbook` 流程引擎**
   - 放弃原因：静态连线与固定回退次数本质仍是代码版流程上锁（Coze/Dify 范式），在开放式研发任务中僵化且随模型进化贬值。
3. **备选 C：采用本地 `.ndjson` 文件总线 + 原生 PTY 终端注入，或引入“固定总额度 / 按固定轮数暗改路由”**
   - 放弃原因：平行文件总线会与 `host-state.db` 产生双写对账，PTY 输入框启发式检测脆弱；人工总调用次数额度或固定轮数强行劫持路由，会把正常多阶段/逐缺陷修复误判为死循环，不如由内核守住“物理并发槽位 + 确定性 `SIGCHLD` 异常上报 + 纯观测告警”并把决策权留给用户与主线程。

---

## 代价与重议条件

- **代价**：放弃固定步骤状态机与内核级路由劫持后，协作收敛更依赖模型能力、用户态 Skill 约定、确定性状态信号与人的 `Live Steer` 轻干预；首版默认 `max_depth = 1` 暂不开启多层嵌套派生，以换取扁平可观测性与更低排障成本；当前权限只有两档可强制，目录级写委派要等 Provider 能力补齐后才能兑现。
- **重议条件**：
  1. **多代理拆分收益评测门禁**：按普通修复、跨模块变更、需独立证据的 UI 巡检三类场景，在同一候选、模型能力、工具权限与预算下对比“单循环 + 按需 Skill”与“仅增加一个角色”的成功率、独有有效发现、端到端耗时与总 Token；**若单循环已能稳定胜任且无独立权限隔离刚需，应将对应默认推荐角色折回单循环**。复盘时点、比较组与指标按 [ADR 0023](0023-minimal-readonly-delegation.md) 执行。
  2. **确定性高频批处理**：若出现边界完全固定且每日高频重复的确定性流水线，作为外围脚本/定时任务实现，不回流污染协作微内核。
  3. **企业级不可信多租户**：若未来确需独立于主对话权限的强制命令审计拦截，以显式项目安全策略开关形式挂载，不改变单人/小团队默认透传体验。

---

## 来源与引用

- 关联 Issue：[#214](https://github.com/cacayue/workloom/issues/214)
- 唯一架构契约正文：[09 多 Agent 协作编排底座](../architecture/09-orchestrator.md)
- 初版历史讨论溯源（非规范）：[2026-12-03 Workloom 多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)
- 本次重构调研溯源（非规范）：[2026-12-09 多 Agent 编排文献蒸馏、现行设计核查与极薄协作蓝图](../refs/2026-12-09-multi-agent-orchestration-principles/README.md)
