---
type: dev-plan
issue: 343
related_issues: [344]
milestone: M1.7
track: delegation-contracts-and-api
status: active
code_status: not_started
verify_status: not_started
prs: []
created_at: 2026-12-13
updated_at: 2026-12-13
---

# M1.7 F3 · 跨端控制面契约与统一门面实施计划

## 目标边界与授权

- **对应本地工作项（已获授权）**：
  - 切片 1（先行）：[F3-A · 跨端委派契约、`OrchestrationFacade` 统一门面与 `@Agent` 显式目标传递](../../work/m1.7-f3a-delegation-contracts-and-facade.md)（`#343`）
  - 切片 2（依赖 F3-A）：[F3-B · 父快照委派摘要、只读子线程网关隔离与双流 `throughSeq` 追平](../../work/m1.7-f3b-delegation-snapshot-readonly-and-sse.md)（`#344`）
- **明确不做（Non-Goals）**：
  - 不修改 `apps/desktop` 任何 UI 或 Storybook 文件（归 F4）；
  - 不新增成员信箱（`msg_send` / `msg_read`）、`Live Steer`、写协作或运行隔离（归后续里程碑）；
  - 不另建平行 `@Agent` 任务运行时或绕过 `thread_events` 的第二套 SSE 通道；
  - 桌面端只读查看子报告路由**不触发**父线程消费核销（消费核销严格仅由主 Agent 调 MCP `agent_read_result` 并在消费 Run 正常结束后完成）。
- **4B 定向写测授权（已获用户批准）**：
  - `F3-A`：`apps/server/src/runtime/__tests__/orchestration-facade.test.ts`（统一门面复用、手动/工具取消同裁决、桌面查看不核销、普通文本不派发、`@Agent` 显式目标未调用/拒派标「未派发」）
  - `F3-B`：`apps/server/src/runtime/__tests__/delegation-control-plane-sse.test.ts`（父快照委派摘要、主侧栏与索引流隐藏子线程、只读子线程写网关全拦与只读订阅放行、父子双流各自 `throughSeq` 断线追平）

## 设计与分析索引

- 里程碑验收口径：[docs/milestones/M1.7.md](../../milestones/M1.7.md#f3-delegation-contracts-and-api--跨端控制面契约与统一门面)
- 架构规范：
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#只读委派与结果回传)
  - [docs/architecture/09-orchestrator.md](../../architecture/09-orchestrator.md#6-全工作台接入协议多模型落地路径与验证对齐)
- 避坑清单：[docs/lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md](../../lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md)

## 开发前四项检查

1. **归属与模块化边界**：
   - **契约层（`packages/contracts/src/runtime/`）**：新增 `delegation.ts` 定义跨端委派摘要、未派发记录、结果视图与取消裁决；在 `thread.ts` 补齐 `readOnly` / `parentThreadId`，在 `send-command.ts` / `thread-input.ts` / `thread-contract.ts` / `thread-read.ts` 接入显式 `delegationTarget`、三条委派路由、父快照 `delegations` 与 `delegationUpdated` 事件。
   - **统一门面（`apps/server/src/runtime/orchestration-facade.ts`，新增独立模块）**：收口 `spawn` / `list` / `readResult` / `cancel`，避免把新增职责塞回已近 400 行的 `runtime-host.ts`；本地 MCP `orchestration-handlers.ts` 与桌面 oRPC `routers.ts` 均作为薄适配层调用同一 `OrchestrationFacade`。
   - **存储与投影层（`apps/server/src/persistence/runtime/`）**：`delegation-store.ts` 负责委派账本、拒派记录与同事务追加父线程 `delegationUpdated` 事件；`thread-read-store.ts` 负责根线程列表过滤（隐藏子线程）、统一透出 `readOnly` / `parentThreadId` 与父快照 `delegations` 投影。
   - **事件总线与发送网关**：`thread-event-bus.ts` 过滤只读子线程不推送至全局索引流 `bus.index`；`runtime-host.ts` / `queue-store.ts` / `workspace-store.ts` 统一在写入口拦截 `readOnly` 子线程返回 `Thread:ReadOnly`（409）。
2. **实现选择与关键权衡**：
   - **复用现有 L0 `thread_events` + SSE**：不另建平行协作 SSE 端点；父线程通过 `/api/threads/:parentThreadId/stream?afterSeq=...` 接收 `delegationUpdated` 增量，右侧协作抽屉展开成员时按需订阅 `/api/threads/:childThreadId/stream?afterSeq=...`，父子各自维护独立 `throughSeq`，遵循 T3 独立投影谱系原则。
   - **桌面只读查看 vs MCP 消费读回**：`OrchestrationFacade.readResult` 接收 `mode: "mcp_consume" | "readonly_view"`。桌面端走 `readonly_view` 绝不写 `read_at` 或核销通知；仅主 Agent 经 MCP `agent_read_result` 走 `mcp_consume` 才标记已读并参与消费 Run 完结闭环。
   - **「未派发」真源**：在 `thread_inputs` 新增可空 `delegation_target_json`（及可选拒派审计/表记录），普通文本包含 `@Agent` 时该列为 `NULL`（零挂载、不触发）；当次输入显式携带 `delegationTarget` 时持久化目标，并在 `spawn` 被拒时写入父线程拒派记录。投影时若带显式目标的父 Run 已进入终态（或当前存在拒派记录）且未产生对应已受理委派，即确定性产出 `not_dispatched` 摘要及原因（`agent_did_not_spawn` 或具体 `OrchestrationErrorCode`）。
3. **多阶段状态与非法转换**：
   - **消费阶段推导（纯函数投影，不增平行状态机）**：
     - 委派未结算 → `null`（运行中/排队/阻塞）
     - 委派已结算且 `readAt === null` → `awaiting_read`（待主线程读取）
     - `readAt !== null` 且 `consumedAt === null` → 若关联消费 Run 仍活跃则为 `processing`，否则若父消费 Run 异常中断/不存在则为 `interrupted_rereadable`（中断可重读）
     - `consumedAt !== null` → `consumed`（父消费 Run 正常结束后归位完成态）
   - **只读子线程非法写转换**：任意对 `readOnly === true` 线程发起的 `send`、`queueAction`、`resumeThread`、`forkFromRun`、`setBinding`、`rename`、`archive`、`settle` 均直接抛 `RuntimeError("Thread:ReadOnly")`（HTTP 409）。
4. **旧入口退役**：
   - `apps/server/src/mcp/orchestration-handlers.ts` 中内联的 `spawn` / `ps` / `read_result` / `kill` 业务逻辑在 F3-A 同切片迁入 `OrchestrationFacade` 并删除重复代码；
   - `runtime-host.ts` 中 `launchThread`/`sendMessage` 原仅供内部测试的 `collaboration?: OrchestrationInput` 统一收口为契约级 `delegationTarget`（内部测试若仍使用可同切片对齐或作为等价输入透传）。

---

## 实施步骤

### 切片 1：F3-A（跨端委派契约、`OrchestrationFacade` 统一门面与 `@Agent` 显式目标传递）

1. **契约定义与扩展（`packages/contracts`）**
   - 新增 `packages/contracts/src/runtime/delegation.ts` 并从 `packages/contracts/src/index.ts` 导出。
   - `thread.ts`：`threadFields` 增补 `readOnly: z.boolean()` 与 `parentThreadId: z.string().nullable()`。
   - `send-command.ts` / `thread-contract.ts` / `thread-input.ts` / `thread-read.ts`：新增可选 `delegationTarget: modelSelectionSchema.exactOptional()`，同步纳入 `SendCommandPayload` 与 `computeSendPayloadFingerprint`；在 `threadsContract` 增补 `listDelegations`、`readDelegationResult`、`cancelDelegation`。
2. **`@Agent` 显式目标持久化与拒派记录（`apps/server/src/persistence/runtime/`）**
   - 为 `thread_inputs` 增加 `delegation_target_json` 列（含 Drizzle SQLite 迁移）及轻量拒派记录（`delegation_rejections` 或 `thread_events` / 账本记录，保持单库原子性），使父线程能确定性投影「未派发（`not_dispatched`）」与已知原因。
   - 仅当输入带结构化 `delegationTarget` 时开启协作挂载（`sessions.setEnabled(threadId, true)`）并 append-only 追加显式目标块；普通文本含 `@Agent` 不触发。
3. **`OrchestrationFacade` 抽离与双端接线**
   - 新建 `apps/server/src/runtime/orchestration-facade.ts`，统一实现 `spawn`、`list`、`readResult`（支持 `readonly_view` 与 `mcp_consume`）、`cancel`（统一返回 `{ delegationId, handle, status, alreadyTerminal, requestedTarget, actualTarget }`）。
   - 重构 `apps/server/src/mcp/orchestration-handlers.ts` 为薄鉴权壳调用 `OrchestrationFacade`。
   - 更新 `apps/server/src/transport/http/routers.ts`，透传 `delegationTarget` 并接线 `listDelegations`、`readDelegationResult`（`readonly_view`）、`cancelDelegation`。
4. **F3-A 验证**
   - 编写并跑通 `apps/server/src/runtime/__tests__/orchestration-facade.test.ts`；执行 `pnpm run check && pnpm test`。

### 切片 2：F3-B（父快照委派摘要、只读子线程网关隔离与双流 `throughSeq` 追平）

1. **父快照与 `delegationUpdated` 增量事件**
   - `packages/contracts/src/runtime/thread-read.ts`：`threadSnapshotSchema` 增加 `delegations: delegationSummaryListSchema.exactOptional()`；`threadChangeSchema`（及 `streamChangeEntrySchema`）新增 `delegationUpdated` 变体。
   - `delegation-store.ts`：在准入、状态变化、阻塞、结算、取消、已读、已消费与拒派时，同事务向父线程 `thread_events` 追加 `delegationUpdated`。
   - `thread-read-store.ts`：`snapshot()` 投影父线程的 `delegations` 摘要（含消费阶段与未派发记录）。
2. **只读子线程列表隔离与写网关全覆盖**
   - `thread-read-store.ts`：`list()` 默认过滤 `isNull(threads.parentThreadId)` 且 `eq(threads.readOnly, false)`；`summary()` 显式输出 `readOnly` 与 `parentThreadId`。
   - `thread-event-bus.ts`：`publishSummary()` 对 `summary.readOnly === true` 的子线程不推送到 `bus.index`。
   - `runtime-host.ts` / `queue-store.ts` / `workspace-store.ts`：确认 `send`、`queueAction`、`resumeThread`、`forkFromRun`、`setBinding`、`rename`、`archive`、`settle` 对只读子线程全部返回 `Thread:ReadOnly`（409），同时放行 `snapshot`、`changes` 与 `/api/threads/:childThreadId/stream`。
3. **F3-B 验证**
   - 编写并跑通 `apps/server/src/runtime/__tests__/delegation-control-plane-sse.test.ts`；执行 `pnpm run check && pnpm test`。

## 验收与旅程映射

- **变更与验收条款**：[M1.7.md F3](../../milestones/M1.7.md#f3-delegation-contracts-and-api--跨端控制面契约与统一门面) & [09-orchestrator.md 实施验收场景 1–3](../../architecture/09-orchestrator.md#实施验收场景目标) → **旅程缺口**：4A 旅程目录暂无 M1.7 委派卡，待 F4 接线实页时补齐 → **主验证位置**：`orchestration-facade.test.ts` 与 `delegation-control-plane-sse.test.ts`（真实 HTTP/oRPC + 双 SSE + SQLite 读回）+ L2 全量门禁 `pnpm run check && pnpm test`。
