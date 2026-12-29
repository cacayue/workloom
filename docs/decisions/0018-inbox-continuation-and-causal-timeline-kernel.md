# ADR 0018：输入信箱解耦、统一续跑原语与单一因果时间线账本

> 会话正文归属以 [ADR 0036](0036-conversation-records.md) 为准。以下保留历史决定。

日期：2026-12-02。所属任务：[Issue #189](https://github.com/cacayue/workloom/issues/189)（能力槽：`m1.4-inbox-continuation-kernel`）。
状态：已实现（[PR #195](https://github.com/cacayue/workloom/pull/195)，详见[归档计划](../plans/archive/2026-12-02-issue-189-inbox-continuation-kernel/PLAN.md)）。

本决定不推翻 [ADR 0007](0007-knowledge-and-native-session-ownership.md)（原生会话为对话正文事实源）、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)（物理双 SQLite 库）、[ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)（oRPC/Zod 契约）与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)（零逐 token 写 SQLite），在其既有边界上**修订（Amends）**：
- [ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md)：将独立表 `run_timeline_items` 并入 `thread_events` 线程级单一单调因果账本；将运行中 `steer` / `queue` 受理统一归口至 `thread_inputs`；
- [ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)：借 M1.4 清理旧测试 DB 的窗口期做 Baseline Schema 重建，彻底移除 `attempts.released_at` / `released_by` 历史兼容列；
- [ADR 0017](0017-optional-restart-continuation.md)：将 `runs.restart_continuation_of_run_id` 升格并迁入输入驱动的 `thread_inputs` 统一续跑原语（覆盖 `restart_auto` 与 `manual_resume`），保留默认关闭与 5 分钟 3 次熔断底线。

后续极薄多 Agent 协作编排底座对本内核（`thread_inputs`、`runs` 与单调 `thread_events.seq`）的复用边界、运行中 `Live Steer`、父取消不可逆终态裁决与 `subagent_wake` 短指针唤醒扩展经 [ADR 0020](0020-workbench-step-orchestrator-and-interaction-boundaries.md) 增补。

## 决定与范围

1. **Baseline SQLite Schema 重建（清理旧测试 DB）**
   - M1.4 尚处内部研发期、无外部生产数据。`host-state.db` 采用全新 Baseline Schema：移除 `attempts.released_at` / `released_by`、`outbox_dispatches` 与 `run_timeline_items`。
   - Host 启动时通过 Schema Version 守卫检测旧测试库，自动备份归档旧文件并按新 Baseline 重建，不编写老测试数据的向前迁移脚本。

2. **待发输入信箱（`thread_inputs`）与单车道 `runs` 彻底解耦**
   - 新增 `thread_inputs` 表承载所有待处理与已受理输入：`id`、`thread_id`、`source_kind ('user' | 'continuation')`、`continuation_json`、`delivery_mode ('auto' | 'steer' | 'queue')`、`status ('queued' | 'dispatched' | 'cancelled')`、`position`（事务内紧凑整数排序）、`prompt`、`selection_json`、`policy_json`、`attachments_json`（为 `m1.4-attachments-v1` 预留）、`target_run_id`、`last_preflight_error_json`。
   - **Steer 统一入账**：运行中发送 `Steer` 同样先写入 `thread_inputs`（`delivery_mode = 'steer'`，`target_run_id = activeRunId`），复用幂等指纹、附件引用与因果溯源，零旁路特例。
   - **退役 `outbox_dispatches`**：`runs` 保留单车道每线程唯一活跃索引并外键关联 `input_id → thread_inputs.id`，不再提前为排队消息创建 `status = 'queued'` 的幽灵 Run；`edit / reorder / cancel / promote_to_steer` 仅作用于 `thread_inputs.status = 'queued'`。
   - **幂等回执锚定 `input_id`**：`command_receipts` 改为外键锚定 `input_id NOT NULL`（`run_id` 可空），统一覆盖即时发送、队列入队与 Steer 插话幂等重放。

3. **线程级队列流控（`queue_state`）与出队二次校验**
   - `threads` 表新增 `queue_state ('active' | 'paused')` 与 `queue_pause_reason ('user_stop' | 'preflight_failed' | null)`：
     - 进入 `paused`：① 用户主动 Stop 且队列非空（`user_stop`）；② 队首出队二次校验失败（工作区/权限失效或存在未决 `pendingRequests`，记 `preflight_failed`）。二次校验失败时队首输入**保持 `queued`** 并记录 `last_preflight_error`，不丢用户输入、不死循环重试。
     - 回到 `active`：① 用户触发 `resumeThread`（`▶`）；② 待发队列全部清空（取消或提升）时自动归位 `active`。
     - `paused` 且队列非空时新发消息：追加队尾并保持 `paused`，不偷跑被 Stop 拦截的旧队列。

4. **输入驱动的统一续跑原语（分层守卫）**
   - 移除 `runs.restart_continuation_of_run_id`，续跑来源统一记录在 `thread_inputs` 的 `source_kind = 'continuation'` 与 `continuation_json ({ kind: 'restart_auto' | 'manual_resume', sourceRunId })`（为 M1.5 `context_handoff` 与 M2+ `subagent_wake` 预留扩展位）。
   - **共同硬守卫**：线程未归档/未收尾、无活跃 Run、无未决 `pendingRequests`。
   - **人工 `▶`（`resumeThread`）统一裁决**：若 `queue_state === 'paused'` 且队列非空，解除挂起放行队首（不注入 `CONTINUE_PROMPT`）；否则若最近 Run 为 `cancelled` / `failed`，写入一条 `manual_resume` 续跑输入并调度（不受自动重启 3 次熔断限制）。
   - **重启自动续跑（`restart_auto`）**：保留 [ADR 0017](0017-optional-restart-continuation.md) 全部防失控守卫（全局开关默认关闭、用户主动 Stop 拦截、`/clear` 等原生维护命令拦截、5 分钟内连续链长 ≥ 3 熔断）。

5. **单一线程单调因果时间线账本（`thread_events` 升级）**
   - 严守零流式正文、零逐 token 写库红线，将 `run_timeline_items` 并入 `thread_events`，按线程单调递增 `seq` 统一记录 7 类低频因果事件：
     `threadUpdated`、`bindingUpdated`、`inputUpdated`、`runUpdated`、`attemptUpdated`、`timelineItemRecorded`、`systemMarkerRecorded`（含 `selection_changed`、`continuation_notice` 及预留 `context_handoff`）。
   - `thread_events.seq` 同时作为 `ThreadSnapshot.throughSeq` 与后续 `m1.4-single-stream-sync` 单通道增量推送的唯一断点续传游标。

## 真实备选对比

| 维度 | 备选 A：沿用 T3 `queued-run`（提前创建 `queued` Run） | 备选 B：保留 `thread_events` + `run_timeline_items` 双表 | 选定方案（ADR 0018） |
| --- | --- | --- | --- |
| Run 状态机纯净度 | `runs` 混入大量从未执行的幽灵 Run，处处需补 `!neverStarted` 判断 | — | `thread_inputs` 与单车道 `runs` 解耦，Run 只表达真实执行权 |
| 续跑来源扩展性 | `runs` 堆叠 `restart_continuation_of_run_id` / `delegated_task_id` 等专用列 | — | 续跑来源统一归属 `thread_inputs.continuation_json`，单一事实源 |
| 时间线与增量游标 | — | 前端需双源拼装，刷新与增量同步易漂移 | 7 类低频因果事件共享单表线程单调 `seq`，零拼装、零正文写库 |

## 原因、代价与重议条件

- **原因**：M1.3 的 `outbox_dispatches` 1:1 绑定 `run_id`，`send-eligibility` 见活跃 Run 即拒收，`run_timeline_items` 与 `thread_events` 双表割裂，无法干净承接 M1.4 的运行中 Queue/Steer、6 态主按钮、单通道增量同步与两阶段附件引用。借 M1.4 清理旧测试 DB 的机会一次性重构对话底座，可消除三套状态同步与双表拼装底债。
- **代价**：
  - 需一次性升级 `packages/contracts`、`apps/server` 持久化/运行时层及 `apps/desktop` 最小适配；
  - 旧开发环境的测试 `host-state.db` 启动时会被自动备份归档并从空库重建（原生 Provider 历史文件不受影响）。
- **重议条件**：
  - 若未来正式对外发布后需调整 `host-state.db` 结构，必须恢复严格的向前增量 SQL 迁移策略，不再采用备份重建；
  - 若 M2+ 引入多 Agent 后台任务唤醒优先级调度（如防止用户排队与子 Agent 唤醒互相饿死），可在 `thread_inputs` 出队选择器中引入独立排序策略，而不破坏“输入信箱与单车道 Run 解耦”的核心边界。
