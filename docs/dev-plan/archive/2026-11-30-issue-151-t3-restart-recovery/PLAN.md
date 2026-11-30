---
type: dev-plan
issue: 151
milestone: M1.3
track: foundation
code_status: merged
verify_status: pending
prs: [155]
updated_at: 2026-11-30
created_at: 2026-11-30
task_type: 对标 T3 重构重启恢复与进程清场机制，彻底废除 needsReconciliation 与人工解除
status: archived
---

# #151 对标 T3 重构重启恢复与进程清场机制，彻底废除 needsReconciliation 与人工解除

所属 [Issue #151](https://github.com/cacayue/workloom/issues/151)，垂直切片子单：[S1 #152](https://github.com/cacayue/workloom/issues/152) → [S2 #153](https://github.com/cacayue/workloom/issues/153) → [S3 #154](https://github.com/cacayue/workloom/issues/154)。实施基线：`milestone/m1.3`（`0f7e430b`）。既有架构约束：[02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)、[ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)、[ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md)。参考实现：`Reference/agent-runtimes/t3code`（`apps/server/src/process/providerProcesses.ts`、`apps/server/src/process/agentScope.ts`、`apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts`、`apps/server/src/orchestration-v2/RestartContinuation.ts`）。

**目标与授权**：对标 T3 Code 的 `No provider process survives the server` 硬不变量，用**进程所有权登记 + 启动屏障清场 + 优雅停机结算 + 运行期断连主动杀进程**从根因消灭重启/断连不确定性，并全链路废除 `needsReconciliation` 发送框硬锁与「人工解除」API/UI，使后端重启后会话立即可继续对话。本阶段仅完成建单与 `PLAN.md` 落盘；编码实施、测试调整、提交、推送与合入须按后续授权推进。

**非目标**：
- 首期不包含对标 T3 `RestartContinuation` 的“重启后自动注入 `CONTINUE_PROMPT` 续跑”（作为后续可选增强切片 S4）；
- 首期不重建 SQLite `attempts` 表结构（历史 `released_at` / `released_by` 列保留可空、读写层忽略）；
- 遵守默认 4A 测试边界；S2/S3 涉及删除或更新既有 `needsReconciliation` / `confirmRelease` 测试断言时，须在实施前明确确认 4B 写测试授权。

**已确认架构取舍**：
1. **对标 T3，直接废除人工解除**：不再保留 `needsReconciliation` 阻塞态或“人工确认解除”按钮；`attempt.dispatch.loss`（`ackLost` / `streamLost` / `hostRestart`）仅保留为可观测事实字段，用于时间线展示与排障。
2. **先建安全底座，再拆阻塞锁**：严格按 S1（进程清场）→ S2（停机与断连自动收口）→ S3（契约/后端/前端/文档拆除人工解除）顺序推进，绝不在缺少物理清场保障前移除发送拦截。

## 1. 所有权与核心不变量

| 职责 | 唯一所有者 | 不变量 |
| --- | --- | --- |
| Provider 子进程所有权登记与启动清场 | `apps/server/src/process/provider-process-registry.ts`、`apps/server/src/process/agent-scope.ts`（在 [main.ts](../../../../apps/server/src/main.ts) 包装 `ChildProcessSpawner` 注入） | Host 启动并开放任何命令前，必须先清场上一已死 Host 遗留的全部 Provider 子进程；存在同 `stateDir` 其他活跃 Host 时绝不误杀对方进程；按 `pid + boot_id:startTime` 校验绝不误杀复用 PID；极端情况遇杀不死的孤儿进程仅记 warning 并保留记录留待下次重试，绝不阻塞启动或锁死线程。 |
| 优雅停机与崩溃启动状态收敛 | [runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts)、[execution-store.ts](../../../../apps/server/src/persistence/runtime/execution-store.ts) | 停机严格按 `accepting = false` → `executor.closeAll` → `store.shutdownActiveRuns` → `liveHub.closeAll` 执行；崩溃重启在启动清场后由 `recoverPreviousProcess` 将遗留 `queued`/`running` Run 统一收口为 `cancelled`（保留 `lossReason: "hostRestart"` 事实），不伪造原生结束时间、不重放已作废 outbox。 |
| 运行期断连清进程收口 | [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) | 触发 `ackLost` / `streamLost` 时，必须主动调用 `closeSession(threadId)` 确认终止故障子进程，再将 Run 收口为 `failed`（给出清晰断连错误），绝不静默自动重试，也不锁死输入框。 |
| 发送资格判定与跨端契约 | [send-eligibility.ts](../../../../apps/server/src/runtime/send-eligibility.ts)、[send-command.ts](../../../../packages/contracts/src/runtime/send-command.ts)、[thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts)、[attempt.ts](../../../../packages/contracts/src/runtime/attempt.ts) | `ThreadSendBlock` 仅保留 `threadBusy`；删除 `POST /api/threads/{threadId}/attempts/{attemptId}/release`、`Attempt.release`、`ReconciliationStore` 与桌面端 `<Reconciliation />` 交互；时间线仅对重启中断展示轻量中性提示。 |

## 2. 垂直切片实施步骤

### Step 1（S1 · [#152](https://github.com/cacayue/workloom/issues/152)）· Provider 进程所有权登记与启动屏障清场
- **改动对象**：
  - 新增 `apps/server/src/process/provider-process-registry.ts`
  - 新增 `apps/server/src/process/agent-scope.ts`
  - [main.ts](../../../../apps/server/src/main.ts)
- **改动要点**：
  1. 参考 T3 `providerProcesses.ts`，在 `stateDir/provider-processes/<instanceId>.json` 原子写入 `owner { pid, startTime }` 与子进程 `{ pid, startTime, pgid }`；启动时先扫描同 `stateDir` 活跃 Host（`hasOtherLiveOwner`），无其他活跃 Host 时按 `pid + boot_id:startTime` 校验精确 `SIGKILL` 遗留子进程。
  2. 参考 T3 `agentScope.ts`，在 Linux 具备 `systemd-run`/`systemctl` 时按 `stateDir` 哈希放进独立 user slice，启动屏障先 `stop` 遗留 slice；无 systemd 环境自动降级到登记表清场。
  3. 在 [main.ts](../../../../apps/server/src/main.ts) 包装 `ChildProcessSpawner` 注入 Provider 驱动（驱动层零改动），确保启动清场先于 `startRuntimeHost` 执行。
- **验证命令**：`pnpm run check:fast`；手工模拟 `SIGKILL` 杀掉 Server 后重启，确认遗留 Codex 子进程被自动清场。
- **预期结果**：强杀重启后无遗留 Provider 子进程，同 `stateDir` 多实例不互杀。
- **回退条件**：新增进程包装层未改动任何契约与持久化表，异常可直接移除 `main.ts` 包装层回退。

### Step 2（S2 · [#153](https://github.com/cacayue/workloom/issues/153)）· 优雅停机结算、启动自动收口与运行期断连清进程
- **依赖**：S1（#152）
- **改动对象**：
  - [runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts)
  - [execution-store.ts](../../../../apps/server/src/persistence/runtime/execution-store.ts)
  - [runtime-ports.ts](../../../../apps/server/src/runtime/runtime-ports.ts)
  - [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts)
- **改动要点**：
  1. 调整 [runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts) 停机 finalizer 顺序：`accepting = false` → `executor.closeAll` → `store.shutdownActiveRuns(now())` → `liveHub.closeAll()`。
  2. 在 [execution-store.ts](../../../../apps/server/src/persistence/runtime/execution-store.ts) 新增 `shutdownActiveRuns(at)` 将活跃 Run 与未终结 Attempt 收口为 `cancelled` 并作废 pending/claimed outbox；更新 `recoverPreviousProcess(at)` 在 S1 清场后将遗留 `queued`/`running` Run 统一收口为 `cancelled`（保留 `lossReason: "hostRestart"`，不再写 `"Provider 回合结果待核对"`）。
  3. 在 [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts) 触发 `ackLost` / `streamLost` 处（L364、L496）主动调用 `closeSession(threadId)` 确认终止故障子进程，再将 Run 收口为 `failed`（清晰错误文案，不自动重放）。
- **验证命令**：`pnpm run check:fast`（既有测试断言调整须先确认 4B 写测试授权）。
- **预期结果**：正常重启与强杀重启后活跃 Run 均自动收敛为 `cancelled`；运行期断连子进程被终止且 Run 收口为 `failed`。
- **回退条件**：仅涉及 `apps/server` 运行时与存储收口逻辑，可按单票回退。

### Step 3（S3 · [#154](https://github.com/cacayue/workloom/issues/154)）· 契约/后端/桌面端与文档全链路废除 `needsReconciliation` 与人工解除
- **依赖**：S2（#153）
- **改动对象**：
  - 架构文档：[02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)
  - 共享契约：删除 `packages/contracts/src/runtime/reconciliation.ts`，更新 [index.ts](../../../../packages/contracts/src/index.ts)、[thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts)、[send-command.ts](../../../../packages/contracts/src/runtime/send-command.ts)、[attempt.ts](../../../../packages/contracts/src/runtime/attempt.ts)
  - 后端：删除 `apps/server/src/runtime/reconciliation.ts` 与 [reconciliation-store.ts](../../../../apps/server/src/persistence/runtime/reconciliation-store.ts)，更新 [send-eligibility.ts](../../../../apps/server/src/runtime/send-eligibility.ts)、[runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts)、[routers.ts](../../../../apps/server/src/transport/http/routers.ts)、[runtime-ports.ts](../../../../apps/server/src/runtime/runtime-ports.ts)、[sqlite-runtime-stores.ts](../../../../apps/server/src/persistence/runtime/sqlite-runtime-stores.ts)
  - 桌面端：[Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)、[conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)、[sidebar-status.ts](../../../../apps/desktop/src/components/workbench/sidebar-status.ts)、[thread-index.ts](../../../../apps/desktop/src/features/thread/thread-index.ts)
- **改动要点**：
  1. 修订 [02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)（「发送、原生回合与待核对」小节），正式废除“待核对阻塞”与“显式人工确认解除”条款。
  2. 契约层删除 `confirmRelease*`、`release` 路由、`ThreadSendBlock.needsReconciliation` 与 `Attempt.release`。
  3. 后端移除 `ReconciliationStore` 与 `release` handler；`evaluateThreadSendBlock` 简化为只检查 `activeRun`（`threadBusy`）；SQLite `attempts` 表历史列 `released_at` / `released_by` 保留可空、读写层忽略。
  4. 桌面端移除 `<Reconciliation />`、`needsReview`、侧边栏「待核对」状态及收尾拦截；时间线对重启中断的 `cancelled` Run 显示轻量中性提示，输入框立即可用。
- **验证命令**：跨包契约变更，执行完整门禁 `pnpm run check && pnpm test`（删除/更新既有测试须先确认 4B 写测试授权）。
- **预期结果**：`rg "needsReconciliation|confirmRelease" apps/ packages/` 归零；重启或断连后输入框无锁定、可直接沿用原 Provider 会话继续对话。
- **回退条件**：S3 为单一契约+前后端联动切片，异常可整体回退本 PR 而不影响 S1/S2 底座。

### 可选后续（S4 · 暂不建单）
- 对标 T3 `RestartContinuation.ts`，按需增加“服务重启后自动注入 `CONTINUE_PROMPT` 续跑”可选开关（默认关闭，带 5 分钟内最多 3 次连环崩溃熔断）。

## 3. 验收标准与 Test Selection

- **代码静态与测试边界**：
  - 默认遵守 [4A 边界](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md) 与 [测试编写边界](../../../handbook/standards/engineering-and-writing.md#测试编写边界)：不擅自新增、修改或删除测试文件；由于 S2/S3 将改变既有 `execution-store.test.ts`、`run-executor.test.ts` 等围绕 `needsReconciliation` / `confirmRelease` 的测试行为，开工 S2/S3 前须获 **4B 写测试授权**。
  - S1 / S2 内环验证：`pnpm run check:fast`
  - S3 跨包契约变更与收口验证：`pnpm run check && pnpm test`
- **实机验收清单**：
  1. 正常重启后端：运行中的会话自动收敛为 `cancelled`，刷新后时间线清晰提示中断，输入框无锁定，可直接发下一条消息并沿用原 Provider 会话；
  2. `SIGKILL` 强杀后端再重启：新 Host 启动自动清场遗留 Codex 子进程，原回合收口为 `cancelled`，无双进程并发写同一 worktree，立即可继续发送；
  3. 运行期断连（`ackLost` / `streamLost`）：Host 主动杀掉异常子进程，回合收口为 `failed` 并展示明确错误，不自动重放，用户可直接继续发消息；
  4. `rg "needsReconciliation|confirmRelease" apps/ packages/` 归零。

## 4. 坐标与证据

- 主重构任务：[Issue #151](https://github.com/cacayue/workloom/issues/151)
- 垂直切片子单：
  - S1：[Issue #152](https://github.com/cacayue/workloom/issues/152)
  - S2：[Issue #153](https://github.com/cacayue/workloom/issues/153)
  - S3：[Issue #154](https://github.com/cacayue/workloom/issues/154)
- 参考项目（本地 `Reference/`）：
  - `Reference/agent-runtimes/t3code/apps/server/src/process/providerProcesses.ts`
  - `Reference/agent-runtimes/t3code/apps/server/src/process/agentScope.ts`
  - `Reference/agent-runtimes/t3code/apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts`
  - `Reference/agent-runtimes/t3code/apps/server/src/orchestration-v2/RestartContinuation.ts`
