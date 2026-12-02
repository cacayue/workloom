# 设计：输入信箱解耦、统一续跑原语与单一因果时间线账本

所属任务：[Issue #189](https://github.com/cacayue/workloom/issues/189) · 关联决策：[ADR 0018](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) · 实施总纲：[PLAN.md](PLAN.md)。

## 目标与不变量

1. **单车道执行不变量**：同一 Thread 任意时刻最多存在 1 条活跃 Run（`queued | running`），由 SQLite 唯一部分索引强制兜底。
2. **输入不丢不偷跑不变量**：用户提交的排队输入独立持久化于 `thread_inputs`；用户主动 Stop 或出队二次校验失败时，线程进入 `paused` 且队首保持 `queued`，绝不静默丢弃或偷跑。
3. **零正文 / 零逐 token 写库不变量**（继承 ADR 0007 / ADR 0010）：`thread_events` 仅记录低频结构与因果锚点，绝不保存流式消息正文、思考文本或工具输出正文。
4. **单一因果游标不变量**：`thread_events.seq` 在 Thread 维度严格单调递增，同时服务于历史因果时间线与下游 `m1.4-single-stream-sync` 增量续传。

## 架构与模块边界

```text
@workloom/contracts (oRPC / Zod 唯一线协议事实源)
  ├── runtime/thread-input.ts     (ThreadInput, ContinuationMeta, QueueState, DeliveryMode)
  ├── runtime/run.ts              (Run.inputId，移除 restartContinuationOfRunId)
  ├── runtime/send-command.ts     (deliveryMode, attachments 预留, CommandReceipt.inputId)
  └── runtime/thread-read.ts      (7 类 ThreadChange, ThreadSnapshot.throughSeq)
        │
        ▼
apps/server/src/persistence/runtime/ (唯一 SQLite 事务写入边界)
  ├── host-state-db.ts            (Baseline Schema Version 守卫 + 旧测试库自动备份重建)
  ├── schema.ts                   (threads, thread_inputs, runs, attempts, command_receipts, thread_events)
  ├── runtime-store.ts            (输入受理、幂等回执、queued 输入编辑/重排/取消/提升)
  ├── execution-store.ts          (出队认领、二次校验失败挂起、Stop 挂起、统一续跑入队)
  └── thread-events.ts            (单表 7 类低频因果事件事务追加)
        │
        ▼
apps/server/src/runtime/ (用例编排与调度，不含 Provider 原生协议)
  ├── send-eligibility.ts         (运行中 auto/steer/queue 裁决与未决请求拦截)
  ├── runtime-host.ts             (单车道出队循环、出队二次校验、resumeThread、restart_auto 分层守卫)
  └── run-executor.ts             (Steer 投递、timelineItemRecorded / systemMarkerRecorded 低频落账)
```

## 开发前检查

1. **归属与唯一入口**
   - 跨端输入/续跑/因果事件契约唯一归属 `packages/contracts/src/runtime/`。
   - SQLite 表结构与状态事务唯一归属 `apps/server/src/persistence/runtime/`（`runtime-store.ts` 与 `execution-store.ts`）。
   - 调度裁决与续跑守卫唯一归属 `apps/server/src/runtime/`（`runtime-host.ts`、`send-eligibility.ts`、`run-executor.ts`）；直接调用方为 `apps/server/src/http/` oRPC 路由与 `apps/desktop` 只读/命令客户端。
2. **实现选择**
   - **扩展与重构既有自建模块**：在现有 `drizzle-orm` + `better-sqlite3` + `Effect` 运行时内核上直接重构，吸收 T3 `orchestration-v2` 的统一命令归口与防失控守卫思想，避免引入 T3 `queued-run` 幽灵 Run 模型与多 Agent 耦合分支；无新增第三方运行时依赖。
3. **互斥阶段与非法转换**
   - **`thread_inputs.status`**：`queued | dispatched | cancelled`
     - 允许：`queued -> dispatched`（出队绑定新 Run 或提升/投递为 Steer）、`queued -> cancelled`（用户取消）；`edit / reorder / promote_to_steer` 仅允许在 `queued` 态执行。
     - 拒绝：任何离开 `dispatched` 或 `cancelled` 的转换；对非 `queued` 记录执行 `edit / reorder / cancel / promote_to_steer` 一律返回冲突错误。
   - **`threads.queue_state`**：`active | paused`
     - 允许：`active -> paused`（用户 Stop 且队列非空记 `user_stop`，或出队二次校验失败记 `preflight_failed`）；`paused -> active`（`resumeThread` 或队列清空自动归位）。
     - 拒绝：空队列时维持 `paused`（取消/提升清空最后一条排队项须在同一事务内自动归位 `active`）；`paused` 态下调度循环不得自动认领队首。
4. **旧入口退役**
   - 退役对象：`outbox_dispatches` 表、`run_timeline_items` 表、`attempts.released_at / released_by` 列、`runs.restart_continuation_of_run_id` 列、`ThreadSendBlock.threadBusy` 拒收分支（运行中改为入队/Steer）。
   - 迁移与删除判据：本切片（#189）内同步迁移 `apps/server` 全部持久化/运行时调用方与 `apps/desktop` 最小消费方，同 PR 删除上述旧表/旧列与旧分支，无暂留旧入口。

## 接口契约与状态机

### 1. Baseline SQLite Schema 要点

- `threads`：增补 `queue_state TEXT NOT NULL DEFAULT 'active' CHECK (queue_state IN ('active', 'paused'))`、`queue_pause_reason TEXT CHECK (queue_pause_reason IN ('user_stop', 'preflight_failed'))`（约束 `queue_state = 'active'` 时 `queue_pause_reason IS NULL`）。
- `thread_inputs`：
  - `id`（PK）、`thread_id`（FK `threads.id`）、`source_kind ('user' | 'continuation')`、`continuation_json`（`{ kind: 'restart_auto' | 'manual_resume', sourceRunId }`）
  - `delivery_mode ('auto' | 'steer' | 'queue')`、`status ('queued' | 'dispatched' | 'cancelled')`、`position INTEGER NOT NULL`
  - `prompt TEXT NOT NULL`、`selection_json`、`policy_json`、`attachments_json`（预留）
  - `target_run_id`（FK `runs.id`，可空）、`last_preflight_error_json`、`created_at`、`updated_at`
  - 索引：`(thread_id, status, position, created_at, id)` 支撑按序出队与事务内紧凑重排。
- `runs`：新增 `input_id TEXT NOT NULL REFERENCES thread_inputs(id)`，移除 `restart_continuation_of_run_id`，保留 `uniqueIndex(thread_id) WHERE status IN ('queued', 'running')`。
- `command_receipts`：`input_id TEXT NOT NULL REFERENCES thread_inputs(id)`，`run_id TEXT REFERENCES runs(id)`（可空）。

### 2. 续跑与流控状态机

```mermaid
stateDiagram-v2
  direction LR
  state "threads.queue_state" as QS {
    [*] --> active
    active --> paused: "用户 Stop 且队列非空 (user_stop)\n或出队二次校验失败 (preflight_failed)"
    paused --> active: "resumeThread (▶) / 队列清空自动归位"
  }
```

- **`resumeThread(threadId)` 裁决**：
  1. 校验共同硬守卫（未归档/未收尾、无活跃 Run、无未决 `pendingRequests`）。
  2. 若 `queue_state === 'paused'` 且存在 `queued` 输入 → 将 `queue_state` 置为 `active`、清空 `queue_pause_reason` 与队首 `last_preflight_error` 并唤醒调度器（**不**注入 `CONTINUE_PROMPT`）。
  3. 否则若最近一次 Run 状态为 `cancelled | failed` → 写入一条 `source_kind = 'continuation', continuation = { kind: 'manual_resume', sourceRunId }` 的 `thread_inputs` 并唤醒调度器（不受 `restart_auto` 3 次熔断限制）。
- **`restart_auto` 附加守卫**：受 `continueThreadsAfterRestart` 开关控制（默认 `false`），额外拦截用户主动 Stop、`/clear` 等原生维护命令及 5 分钟内连续 `restart_auto` 链长 ≥ 3。
- **`paused` 态新发消息**：队列非空时追加至队尾并保持 `paused`，不偷跑被 Stop 拦截的旧队列。

### 3. 统一因果时间线账本（`thread_events` · 7 类事件）

在事务内按线程单调 `seq` 追加，严守零流式正文红线：
1. `threadUpdated`（含 `queueState` / `queuePauseReason` / `settledAt` / `title`）
2. `bindingUpdated`
3. `inputUpdated`（入队、编辑、重排、取消、提升为 Steer、出队绑定 Run）
4. `runUpdated`（含 `inputId`）
5. `attemptUpdated`
6. `timelineItemRecorded`（`runId`、`kind: 'reasoning' | 'tool_call' | 'request' | 'assistant_message'`、`refId`、`startedAt`、`finishedAt`）
7. `systemMarkerRecorded`（`markerKind: 'selection_changed' | 'continuation_notice' | 'context_handoff'` 及轻量结构载荷）

## 长期真值提炼目标

- 方案实施验收合入后，同步提炼更新：
  - [docs/architecture/02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)（执行与恢复契约、输入信箱与续跑原语）
  - [apps/server/src/runtime/DOCUMENTATION.md](../../../../apps/server/src/runtime/DOCUMENTATION.md)（更新唯一写入入口与不变量说明）
  - [docs/decisions/0018-inbox-continuation-and-causal-timeline-kernel.md](../../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)（状态更新为已实现并附 PR 链接）
