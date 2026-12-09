# ADR 0020：研发工作台可选步骤编排器、SQLite 单一真源与三域交互授权边界

日期：2026-12-03。
状态：已接受的目标架构（尚未实现，随 M1.6 可选父子 Agent 步骤编排器分阶段落地）。

本决定增补（amends）[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 与 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)，并严格对齐 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)（oRPC + Zod 线协议）、[ADR 0012](0012-desktop-verification-without-test-suite.md) 与 [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md)（Desktop 4A 无断言闭环）。不推翻单协调中心 Host、单车道执行内核与可选研发流程边界，在其之上确立 **研发工作台可选步骤编排器** 的四项长期架构边界：**SQLite 单一编排真源（取消 `plan.md` 每步回写）、同功能纯串行自动接棒与不可逆终态竞态裁决、三域正交聚焦卡授权边界、以及执行期看门狗与工具裁剪护栏**。

## 背景

现有 [02 运行核心与可选研发流程](../architecture/02-runtime-and-providers.md) 与 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 已完成单线程输入信箱、单车道 Run、因果时间线与必要检查门禁的底层设计，但多步骤功能交付仍停留在“人类在阶段边界手工推进”：

1. **缺少自动步进控制面**：3～5 个关联模块的连续实现、确定性 `verifying` 失败回炉、执行期防失控看门狗与父子取消级联尚无正式架构定义。
2. **双写对账与并发冲突风险**：早期预研讨论曾提出“每步结束后由编排器反向回写 `plan.md`”以及“同功能内按 `targetPaths` 静态白名单 Wave 并行”。对照 `T3 Code` 与 `Codeg` 源码实践后确认：前者会在 SQLite 与磁盘 Markdown 之间引入非原子双写崩溃窗口与人工编辑覆写风险；后者会因事前无法穷尽受影响文件导致频繁越界卡死或合并冲突。
3. **模糊“继续”按钮的越权与重放风险**：若业务问答、高危命令/文件审批、人工手改代码后继续校验共用同一张通用聚焦卡，极易出现 Agent 代答越权、断线重启后自动重放高危动作或旧卡片放行人工修改后新代码的安全漏洞。

## 决定与范围

### 1. 复用单车道内核，确立 SQLite 单一编排真源（取消 `plan.md` 每步回写）

- 编排器作为研发工作台显式启用的 **Host 控制面**（遵循 `INV-02`，不绑架普通对话），运行事实与步骤表（`steps`、`outbox_effects`、`interactions` 等）归口 `host-state.db` 主库（不进入可重建的 `knowledge-index.db`），跨进程快照与命令统一以 `packages/contracts` 的 **oRPC + Zod** 表达。
- **取消编排器对 `plan.md` 的每步自动回写**：调度状态、步骤顺序、交接回执（`<= 200` 字摘要 + `git diff --stat` + `artifact_ref`）全部以 `host-state.db` 为唯一真相源；代码现状以 Git 工作区与三段式 SHA-256 指纹 `worktree_fingerprint`（`HEAD` + `git diff HEAD --binary` + 未跟踪非忽略文件）为唯一真相源。
- 副作用（启动执行、抓取快照、唤醒父线程）通过与状态提交同事务的持久化 Outbox 按线程车道 FIFO 消费，重启后仅重放显式标为 `replay_safe` 的幂等项。

### 2. 同功能纯串行自动接棒、Step/Run 绑定与不可逆终态裁决

- **隔离与并发**：跨功能/顶层主线程用独立 Git Worktree 并行；同功能 Worktree 内由控制面强制 `maxConcurrency = 1` 纯串行自动接棒，废弃 `targetPaths` 静态白名单与共享目录并发文件锁；步骤契约预留 `isolation?: "shared" | "worktree"`（默认 `"shared"`）供高污染步骤按需升级。
- **绑定模型**：每个 Step（含递增 `attempt`）通过 `thread_inputs` 绑定到底层单车道 `Run` / 子线程，记录 `(bound_thread_id, bound_run_id, attempt, cancelled_at, cancelled_run_id)`，派发与唤醒均带 `(step_id, attempt)` 幂等键。复用 `ADR 0018` 单调 `thread_events.seq` 账本，按需增补 `stepUpdated` / `subagentUpdated` 低频因果事件及 `subagent_wake` 续跑输入类型。
- **父取消绝对优先与终态不可逆**：父取消或重规划严格按 `parentThreadLock → childThreadLock` 顺序原子写入取消锚点，撤回全部待决卡片并保留已 `completed` 产物。迟到的子任务成功回执到达时强制降级结算为 `interrupted / disposed`，仅记审计，**绝不自动复活已取消/终态步骤**（不采用自动 `revive_step`），并由 `thread_inputs` 出队二次校验作废残留唤醒。

### 3. 三域正交聚焦卡授权边界（`ask` / `approve` / `gate`）

严禁单一“继续”按钮统包不同性质的授权，强制拆分为三类独立域与服务端护栏：

1. **业务提问域（`ask` / `user_input`）**：仅提交结构化文本或选项答案，**零动作放行效力**，不改变 `RuntimeMode`，不豁免后续工具权限检查；父代理优先自解，解不了直接发卡（不派生 15 秒只读检索子代理，取消 `preparing_question` 中间态）。
2. **高危动作审批域（`approve`）**：仅绑定 `(request_id, provider_session_id, run_id, attempt)` 的单笔原生阻塞请求，**物理禁止 Agent/MCP 代答**，服务端单次原子消费；进程重启或会话断开后立即标为 `not_resumable / cancelled`，**绝不自动重试高危动作**。
3. **人工接管与继续门禁域（`gate`）**：用于挂起后人工手改代码选择“注入 diff 恢复推理”或“跳过推理直接 `verifying`”。提交必须携带 `(expected_worktree_fingerprint, step_seq, expected_thread_seq)`，服务端锁内重算指纹失配即返回 `409 Conflict` 刷新重签；“直接校验”只运行已授权检查，不顺带重试此前被拦截的高危操作。

### 4. 执行期看门狗、工具裁剪与验证边界对齐

- **`verifying` 限次回炉**：确定性门禁失败最多自动回炉 2 次，第 3 次保留代码与报错现场切入 `awaiting_user`（计数独立于 [ADR 0017](0017-optional-restart-continuation.md) 的 Host 重启崩溃熔断）。
- **三道执行期看门狗**：60s 空闲超时重连 1 次后熔断、非只读工具调用签名连续重复 `>= 4` 次中断、单步上限 25 Turns；触发后保留现场转 `awaiting_user`。
- **角色工具裁剪与权限收窄**：子代理在工具执行器层按角色白名单裁剪并**默认剥离递归派生子代理的工具**；权限继承父权限且只缩不扩，工作区外写盘、破坏性 Git/DB、高危外部副作用执行前硬拦截。
- **验证对齐**：Desktop 抽屉与聚焦卡走 [ADR 0012](0012-desktop-verification-without-test-suite.md) / [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md) 的 4A 闭环，**不引入 `ariaSnapshot` 自动断言套件**；后端编排状态机与 SQLite 恢复逻辑按授权保留精简确定性 Vitest 套件。

## 备选方案与取舍

1. **备选 A：每步结束由编排器反向回写 `plan.md` 作为交接真源**
   - 放弃原因：引入 SQLite 与磁盘文件双写窗口、崩溃对账复杂度与人工编辑冲突；改为 SQLite 单一交接真源后整套状态机更薄且无双写漂移。
2. **备选 B：同功能内按 `targetPaths` 白名单进行 Wave 并行**
   - 放弃原因：真实开发常需修改范围外公共文件，静态白名单易卡死且并发锁/嵌套 Worktree 合并成本高于 3～5 模块并行收益；改为跨功能 Worktree 并行 + 同功能纯串行接棒。
3. **备选 C：引入 15 秒只读检索子代理（`preparing_question`）与自动 `revive_step`**
   - 放弃原因：检索子代理增加中间态与超时降级复杂度；自动 `revive_step` 在异步父取消场景下存在迟到回执误复活风险，均予以剔除。

## 代价与重议条件

- **代价**：同功能内多模块放弃共享目录并行提速；取消每步写回 `plan.md` 后，用户查看实时步骤进度依赖右侧步骤抽屉（或显式导出摘要）。
- **重议条件**：当单个功能拆分超过 8 个以上高度解耦模块且同功能串行耗时成为明确瓶颈时，再评估按需多临时 Worktree 并行与自动合入裁决；当跨主线程多 Agent 协同成为 M5 核心需求时，再在此内核上扩展跨线程编排。

## 来源与引用

- 关联 Issue：[#214](https://github.com/cacayue/workloom/issues/214)
- 目标架构正文：[09 研发工作台可选步骤编排器](../architecture/09-orchestrator.md)
- 讨论背景溯源（非规范）：[Workloom 多代理任务编排讨论专题](../refs/2026-12-03-workloom-orchestration/README.md)
