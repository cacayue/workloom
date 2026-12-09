---
type: dev-plan
issue: 189
milestone: M1.4
track: foundation
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [195]
created_at: 2026-12-02
updated_at: 2026-12-02
---

# M1.4 输入信箱、统一续跑原语与因果时间线底座

## 目标边界与授权

- **绑定 Issue**：[#189](https://github.com/cacayue/workloom/issues/189)（能力槽：`m1.4-inbox-continuation-kernel`）
- **决策依据**：[ADR 0018](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)（修订 ADR 0011 / 0013 / 0017）
- **纳入范围**：Baseline SQLite Schema 重建与旧测试库自动备份归档、`thread_inputs` 全套仓储与队列用例、单车道 `runs` 出队调度与二次校验、`threads.queue_state` 流控与统一 `resumeThread` / `restart_auto` 续跑原语、7 类低频因果时间线 `thread_events` 账本及跨端契约、`apps/desktop` 最小编译与运行适配。
- **非目标**：单通道增量推送与前端 Reducer（`m1.4-single-stream-sync`）、6 态主按钮与队列 UI（`m1.4-steer-and-queue`）、两阶段附件 HTTP 上传端点（`m1.4-attachments-v1`）、多 Agent / Subagent / Snooze（M2+）。
- **当前授权**：已获建单、工作树、计划/ADR 落盘、S1–S4 代码实施与后端 4B 确定性测试更新授权；`apps/desktop` 遵守 ADR 0012 不设自动化断言套件；`push` / PR 合并 / 实页验收须按流程推进。

## 设计与分析索引

- [架构与状态机设计](design.md)（含开发前四项检查、Baseline Schema、状态转移与 7 类因果事件契约）
- [ADR 0018：输入信箱解耦、统一续跑原语与单一因果时间线账本](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)

## 开发前检查

完整四项检查（归属与唯一入口、实现四选一、互斥阶段非法转换、旧入口退役判据）见 [design.md · 开发前检查](design.md#开发前检查)。

## 实施步骤

1. **契约层升级（`packages/contracts`）**
   - 新增 `thread-input.ts`（`ThreadInput`、`ContinuationMeta`、`QueueState`、`QueuePauseReason`、`DeliveryMode`、预留 `AttachmentRef`）。
   - 升级 `run.ts`（`inputId` 替换 `restartContinuationOfRunId`）、`send-command.ts`（`deliveryMode`、回执锚定 `inputId`）、`thread-read.ts`（7 类 `ThreadChange` 联合类型与 `ThreadSnapshot`）。
   - 检查：`pnpm --filter @workloom/contracts check`。
2. **Baseline Schema 与仓储重构（`apps/server/src/persistence`）**
   - 重写 `schema.ts` Baseline（新增 `thread_inputs`、`threads.queue_state/queue_pause_reason`；移除 `outbox_dispatches`、`run_timeline_items`、`attempts.released_*`、`runs.restart_continuation_of_run_id`）。
   - 在 `host-state-db.ts` 接入 Schema Version 守卫（旧测试库自动备份归档并重建）。
   - 重构 `runtime-store.ts`、`execution-store.ts`、`thread-read-store.ts`、`thread-events.ts`，落齐 `thread_inputs` 队列编辑/重排/取消/提升为 Steer 与单表因果事件写入。
   - 检查：`pnpm --filter @workloom/server typecheck`。
3. **运行时调度、流控与统一续跑（`apps/server/src/runtime` & HTTP/oRPC 路由）**
   - 更新 `send-eligibility.ts`（遵循 ADR 0011 运行中 `auto/steer/queue` 裁决）、`send-message.ts`、`launch-thread.ts`。
   - 改造 `runtime-host.ts` 调度循环：出队二次校验失败保持 `queued` + `paused(preflight_failed)`；用户 Stop 队列非空置 `paused(user_stop)`；队列清空自动归位 `active`。
   - 实现统一 `resumeThread` 与升级后 `restart_auto` 分层守卫，暴露队列操作与 `resumeThread` oRPC 端点。
   - 检查：服务端构建与既有单测。
4. **桌面端最小适配（`apps/desktop`）**
   - 适配升级后的 `ThreadSnapshot`、`Run`、`CommandReceipt` 与时间线只读投影（不展开新 UI，保持主线可编译可运行）。
   - 检查：`pnpm run check && pnpm test`。
5. **回退条件**
   - 任一步骤若破坏原生历史回读（ADR 0007）或引入逐 token 写 SQLite（ADR 0010），立即停止并回退至上一检查点。

## 验收与坐标

- **代码基线**：`milestone/m1.4` @ `1b95b057`，分支 `feat/issue-189-inbox-continuation-kernel`。
- **实现阶段全量验收**：S1–S4（`#191`–`#194`）及双轴 code-review 修复已完成；全仓执行 `pnpm run check && pnpm test` 与隔离实页验收通过（`verify_status: verified-l2-and-browser`）。
- **未决事项**：无（Q1–Q12 与双轴 review 问题已全部收敛；实页端到端验收随后续交接完成）。
