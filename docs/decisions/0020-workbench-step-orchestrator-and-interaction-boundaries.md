# ADR 0020：Unix 机制/策略分离的多 Agent 协作微内核、正交原语、SQLite 单账本与确定性信号边界

日期：2026-12-03（初版）；2026-12-10（未实现期架构重构，保留决策编号与历史溯源）。  
状态：已接受的目标架构（尚未实现，随 M1.6 极薄多 Agent 协作底座分阶段落地）。

本决定增补（amends）[ADR 0004](0004-optional-plugin-composition.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 与 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)，并严格对齐 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)（oRPC + Zod）、[ADR 0012](0012-desktop-verification-without-test-suite.md) / [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md)（Desktop 4A）与 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md)（Host 本地 MCP Server）。

> **2026-12-10 重构说明**：本决定初版（2026-12-03）曾为研发工作台设计带固定步骤状态机、2 次 `verifying` 回炉、三道执行期硬看门狗与三类强制高危拦截的专用编排器。结合外部文献与源码复盘（见 [2026-12-09 预研专题](../refs/2026-12-09-multi-agent-orchestration-principles/README.md)），在实现前按 **Unix 机制与策略分离（Mechanism, not Policy）** 完成瘦身与泛化：**放弃静态流程引擎、硬看门狗、角色/路径白名单与人工总额度，重塑为工作台无关的 4 组正交原语微内核**。当前完整协议、原语契约与 UI 交互边界由唯一架构正文 [09 多 Agent 协作编排底座](../architecture/09-orchestrator.md) 维护，本 ADR 仅记录长期架构边界、备选取舍与重议条件，不重复复述实现参数。

---

## 背景

[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 已落地单车道运行内核。在需要多模型协同（独立代码复核、运行态浏览器巡检、跨工作台接力）时，初版设计暴露出四项问题：

1. **流程引擎与硬看门狗对前沿模型构成束缚**：写死的步骤流转、固定 60s 超时或 25 Turns 上限易切碎长任务并推高成本，且难以适应开放式软件工程。
2. **绑定研发工作台，难以被 UI/UX 与项目管理工作台复用**（[ADR 0004](0004-optional-plugin-composition.md)）。
3. **主对话已放开权限时另设强制拦截易卡死流程**，但完全无边界又会引发嵌套派生爆炸、互 `@` 死循环、子成员私下互踢不收敛或连续失败空转。
4. **同工作区协作除代码写冲突外，还存在本地端口、临时数据目录与浏览器会话争用**，必须由 Host 提供物理沙盒。

---

## 核心架构边界（决定）

1. **Unix 机制/策略分离：去角色白名单，提供正交进程原语与可选预设别名**
   - Host 不建设静态 `Playbook` DAG、固定步骤状态机或角色白名单；普通单人对话遵循 `INV-02` 零挂载，须由用户或工作台显式启用协作后再暴露工具。
   - 产品选择未定时先呈现最小可判断产物（如同构 Story、截图或入口原型）请人拍板；已有标准明确时，以单循环为默认基线，模型与用户通过正交进程原语（`agent_spawn / agent_kill / agent_ps`）直接指定模型、读写权限、沙盒与指令，各工作台按 [ADR 0004](0004-optional-plugin-composition.md) 注册的 `Role / Crew` 仅作为省打字的**可选快捷预设（Shell Alias）**；能力不齐时直接返回明确前置错误码（`driver_not_registered / mcp_unavailable / scope_not_enforceable / artifact_unreadable`），详述见 [09 协作底座 · 核心机制设计](../architecture/09-orchestrator.md#核心机制设计)。
2. **SQLite 单账本极简信箱、跨模型文本/文件通用介质与唯一交付责任**
   - 取消 `plan.md` 回写，也不建平行 `.ndjson` 文件总线；协作会话、成员、只追加消息表、游标与聚焦卡统一落 `host-state.db`（`INV-03`），复用 `ADR 0018` `thread_inputs` 投递短唤醒指针。
   - `msg_send / msg_read` 采用极简信封（`to / body / wake / refs / reply_to`），不把四格交接做成普通短消息的协议级必填校验；跨厂商接力一律以**纯文本 + 工作区文件路径**为通用介质，原生 `attempt` 指针不可作为跨厂商唯一依据。严格区分 `wake = false`（仅入账）与定向待办/匹配原待办的 `reply_to`（合并唤醒）、抑制自触发、分页 `ack_cursor` 推进游标与回 `idle` 原子复查防跨页沉睡。
   - **发起任务的主线程默认持有交付责任**；`msg_send` 委派工作或直连协作但不转移最终交付责任，具体流程见 [09 协作生命周期与消息游标流转](../architecture/09-orchestrator.md#协作生命周期与消息游标流转)。
3. **两步强制权限边界、物理资源护栏（去总额度、去暗改路由）与确定性 `SIGCHLD` 信号**
   - 子成员有效权限不超过 **父权限 ∩ 预设/角色权限 ∩ 本次委派范围**，由 Host 先算范围再映射目标 Provider 确实能强制执行的模式与工具（不可强制即返回 `scope_not_enforceable`，不借 `cwd` 或提示词假装隔离；写任务改派只读分析不冒充写完成）；已授权范围内透传不重复弹窗，不另建危险命令黑名单；知识文件物理删除继续遵守 [07-knowledge-memory.md](../architecture/07-knowledge-memory.md) 的显式确认规则。
   - 废弃固定 60s/25-Turn 硬看门狗、人工“总调用次数额度”及“按固定轮数劫持消息路由”；内核仅保留物理护机机制——**活跃并发槽位原子预留**与**可配置嵌套深度 `max_depth`（首版默认 `1`，改配置不改协议）**。
   - 借鉴 T3 / Unix `SIGCHLD`：子成员发生确定性物理状态迁移（`completed / failed / interrupted / cancelled / blocked`）时立即向 UI 与父线程上报（问题被答完自动撤回过时唤醒）；停滞空转仅发纯观测告警不暗改路由；单成员草稿暂缓显式标出积压数及恢复入口；`Meter` 回归面向用户的纯观测读数，不注入稳定系统提示词前缀（遵守 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md)）。
4. **共享写租约、沙盒隔离、诚实 `Live Steer`、条件更新取消与务实跨驱动闭环**
   - 跨功能使用独立 Git Worktree，同 Worktree 内**根主线程、写权限子成员与 Host 写工具共用单写租约**，只读成员校验 `worktree_fingerprint`（严证场景用冻结副本）；运行态只读巡检由被测服务直接绑定空闲临时端口、显式注入独立临时数据源与无痕浏览器沙盒，清理前先持久化交付证据（遵循 [ADR 0012](0012-desktop-verification-without-test-suite.md) 仅产 `EvidenceRef`）。
   - 抽屉内分开表达“可接手下一轮”与“此刻可插话”，诚实反馈 `Live Steer`（区分已受理与 `Runtime:SteerUnavailable`）；聚焦卡收敛为单次消费的 `ask` / `gate`（受限模式沿用单笔原生 `approve`）；父取消以 `host-state.db` 单库条件更新为唯一生效点，提交释放锁后再回收进程树与沙盒，迟到回执降级 `disposed`。M1.6 首期优先打通 **Codex 编码 → 另一已注册驱动只读 Review** 真实跨驱动闭环。详述见 [09 核心机制设计](../architecture/09-orchestrator.md#核心机制设计)。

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

- **代价**：放弃固定步骤状态机与内核级路由劫持后，协作收敛更依赖模型能力、用户态 Skill 约定、确定性状态信号与人的 `Live Steer` 轻干预；首版默认 `max_depth = 1` 暂不开启多层嵌套派生，以换取扁平可观测性与更低排障成本。
- **重议条件**：
  1. **多代理拆分收益评测门禁**：按普通修复、跨模块变更、需独立证据的 UI 巡检三类场景，在同一候选、模型能力、工具权限与预算下对比“单循环 + 按需 Skill”与“仅增加一个角色”的成功率、独有有效发现、端到端耗时与总 Token；**若单循环已能稳定胜任且无独立权限隔离刚需，应将对应默认推荐角色折回单循环**。
  2. **确定性高频批处理**：若出现边界完全固定且每日高频重复的确定性流水线，作为外围脚本/定时任务实现，不回流污染协作微内核。
  3. **企业级不可信多租户**：若未来确需独立于主对话权限的强制命令审计拦截，以显式项目安全策略开关形式挂载，不改变单人/小团队默认透传体验。

---

## 来源与引用

- 关联 Issue：[#214](https://github.com/cacayue/workloom/issues/214)
- 唯一架构契约正文：[09 多 Agent 协作编排底座](../architecture/09-orchestrator.md)
- 初版历史讨论溯源（非规范）：[2026-12-03 Workloom 多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)
- 本次重构调研溯源（非规范）：[2026-12-09 多 Agent 编排文献蒸馏、现行设计核查与极薄协作蓝图](../refs/2026-12-09-multi-agent-orchestration-principles/README.md)
