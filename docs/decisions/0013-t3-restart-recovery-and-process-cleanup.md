# ADR 0013：对标 T3 重启恢复、进程清场并废除 needsReconciliation 与人工解除

日期：2026-12-01。所属任务：[Issue #151](https://github.com/cacayue/workloom/issues/151)（垂直切片：[S1 #152](https://github.com/cacayue/workloom/issues/152) · [S2 #153](https://github.com/cacayue/workloom/issues/153) · [S3 #154](https://github.com/cacayue/workloom/issues/154)）。
状态：已接受并已合入（[PR #155](https://github.com/cacayue/workloom/pull/155) 合入 `milestone/m1.3`，详见[实施计划](../plans/archive/2026-11-30-issue-151-t3-restart-recovery/PLAN.md)）。

本决定**修订（Amends）**[ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)、[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 与 [ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md) 中关于 `needsReconciliation` 阻塞态、人工确认解除（`confirmRelease` / `release`）及重启兜底的条款，并同步反映于 [运行核心与可选研发流程](../architecture/02-runtime-and-providers.md)。Host 对运行身份、权限裁决和原生历史回读的所有权不变。

## 决定与范围

1. **进程所有权登记与启动屏障清场（`No provider process survives the server`）**
   - 由 [provider-process-registry.ts](../../apps/server/src/process/provider-process-registry.ts) 与 [agent-scope.ts](../../apps/server/src/process/agent-scope.ts) 组成物理清场底座，在 [main.ts](../../apps/server/src/main.ts) 通过包装 `ChildProcessSpawner` 注入 Provider 驱动（驱动层零侵入）。
   - 每个 Host 实例在 `stateDir/provider-processes/<instanceId>.json` 原子登记 `owner { pid, startTime }` 与子进程 `{ pid, startTime, pgid }`；Linux 具备 `systemd-run`/`systemctl` 时按 `stateDir` 哈希归入独立 user slice，无 systemd 环境自动降级至登记表清场。
   - Host 启动并开放任何命令前，必须先执行启动屏障清场：检测同 `stateDir` 是否存在其他活跃 Host（`hasOtherLiveOwner`），无其他活跃 Host 时按 `pid + boot_id:startTime` 精确 `SIGKILL` 遗留子进程，避免误杀复用 PID 或多实例互杀；极端情况遇杀不死的孤儿进程仅记 warning 并保留记录留待下次重试，不阻塞启动或锁死线程。

2. **优雅停机结算、崩溃重启自动收敛与运行期断连清进程**
   - [runtime-host.ts](../../apps/server/src/runtime/runtime-host.ts) 停机严格按 `accepting = false` → `executor.closeAll` → `store.shutdownActiveRuns` → `liveHub.closeAll` 执行。
   - 崩溃重启在启动屏障清场完成后，由 [execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts) `recoverPreviousProcess` 将遗留 `queued`/`running` Run 统一收敛为 `cancelled`（保留 `lossReason: "hostRestart"` 事实字段），不伪造原生结束时间、不重放已作废 outbox。
   - 运行期触发 `ackLost` / `streamLost` 时，[run-executor.ts](../../apps/server/src/runtime/run-executor.ts) 必须主动调用 `closeSession(threadId)` 终止故障子进程，再将 Run 收口为 `failed` 并呈现明确断连错误，不静默自动重试、也不锁死发送框。

3. **全链路废除 `needsReconciliation` 与人工解除（Amends ADR 0009 / 0010 / 0011）**
   - 跨端契约删除 `confirmRelease*`、`POST /api/threads/{threadId}/attempts/{attemptId}/release`、`ThreadSendBlock.needsReconciliation` 与 `Attempt.release`；`ThreadSendBlock` 仅保留 `threadBusy`；[ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md) 中运行中发送的最高阻塞优先级收敛为未决 `pendingRequests` 与常规并发守卫。
   - 后端删除 `ReconciliationStore` 与 `reconciliation.ts`；SQLite `attempts` 表历史列 `released_at` / `released_by` 保留可空、读写层忽略，不做破坏性表重建（M1.4 Baseline Schema 重建时已按 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 彻底移除）。
   - 桌面端移除 `<Reconciliation />` 交互、侧栏「待核对」状态及收尾拦截；对重启中断的 `cancelled` Run 在时间线展示轻量中性提示，输入框立即可用并沿用原 Provider 会话。

## 真实备选对比

| 维度 | 备选 A：保留 `needsReconciliation` 人工解除 | 备选 B：崩溃重启自动静默重放原消息 | 选定方案（ADR 0013） |
| --- | --- | --- | --- |
| 并发写同一工作树风险 | 仅靠人工勾选确认，不能保证旧子进程已死 | 极易造成重复副作用（重复改文件/执行命令） | 启动屏障物理清场从根因消灭孤儿进程 |
| 重启后用户体验 | 所有中断线程被硬锁，必须逐个点击“人工解除” | 不可控的隐藏续跑 | 自动收敛为 `cancelled` + 轻量提示，立即可续聊 |
| 契约与维护面 | 额外维护 release 路由、仓储、状态分支与 UI 弹窗 | 需复杂的幂等重放与熔断状态机 | 状态机极简，`ThreadSendBlock` 仅保留 `threadBusy` |

## 原因、代价与重议条件

- **原因**：人工解除本质上是用 UI 流程掩盖“无法确认旧 Provider 子进程是否已终止”的工程缺口。一旦在进程层建立登记表 + systemd slice 启动屏障清场，并确保运行期断连主动杀进程，锁死输入框与人工解除便失去存在理由。
- **代价**：
  - 引入平台相关的进程启动时间/cgroup 探测逻辑（需兼容无 systemd 的容器或精简 Linux 环境）；
  - 强杀重启时未落盘的内存态思考流片段仍会丢失，仅依赖原生历史回读与 `lossReason: "hostRestart"` 提示。
- **重议条件**：
  - 若未来引入远程/跨机托管 Provider（无法由本地 Host 进程树或 systemd slice 物理清场），须在独立 ADR 中为远程 Provider 定义租约失效与隔离收口协议；
  - 若需支持“重启后自动注入续跑提示词（对标 T3 `RestartContinuation`）”，作为默认关闭且带连环崩溃熔断的可选能力单独立项，不恢复人工解除锁（已按本条件由 [ADR 0017](0017-optional-restart-continuation.md) 增补实现）。
