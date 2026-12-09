---
owner: apps/server/src/runtime
last_verified_at: 2026-12-02
recheck_when: runtime-host.ts、run-executor.ts、policy-resolver.ts 或 ADR 0013 变更
---

## 职责与非职责

[startRuntimeHost](runtime-host.ts) 装配 launch、send、读取和取消用例。[makeRunExecutor](run-executor.ts) 把已受理的执行派发给适配器。这里不实现 Provider 原生协议。

## 拥有的状态与唯一写入入口

Run/Attempt 的状态变更通过 [RuntimeStores](../shared/ports/runtime-stores.ts) 写入。命令受理由 [createSendCommandStore](../persistence/runtime/runtime-store.ts) 入库，执行事实由 [createRuntimeExecutionStore](../persistence/runtime/execution-store.ts) 入库。实时快照由内存中的 [LiveStreamHub](live-stream-hub.ts) 发布。

## 依赖方向与外部契约

launch 和 send 共用 [prepare](runtime-host.ts)。它从 [resolveModel](../providers/provider-registry.ts) 取得模型与支持的模式，再调用 [resolveExecutionPolicy](policy-resolver.ts) 把请求与槽位上限、适配器能力对照。不支持的模式在准备工作目录与受理命令前拒绝。项目路径由 createWorkspace 检查，通用对话用 [resolveScratchDirectory](scratch-directory.ts) 检查独立非 Git 目录。

## 不能破坏的约束

取消投递 ACK 不是原生终态。ACK 后活跃 Run 仍显示 requested；重启清场另记 hostRestart。恢复使用原生历史，不把 SSE 正文写进 SQLite，见 [ADR 0013](../../../../docs/decisions/0013-t3-restart-recovery-and-process-cleanup.md)。

每个 Thread 以 thread_events.seq 为唯一增量游标。输入行变更由同事务 SQLite 触发器记录状态；其余因果事实经 appendThreadEvent 写入。Run 内节点仅记录首现和终结的引用及时间，正文从原生会话读取。快照在同一读事务内投影节点、系统标记及 throughSeq；下一页使用 afterSeq = throughSeq。

从 Host 库 v3 起，[SQLite 连接](../persistence/sqlite.ts)为输入触发器注册 `input_updated_payload`。触发器用共享 `threadChangeSchema` 校验后才写入账本，校验失败会回滚该语句。写入 `thread_inputs` 须使用已注册该函数的连接；普通 SQLite 客户端仍可只读检查。v2 库由 Drizzle 原地升级，保留数据和事件序号。
