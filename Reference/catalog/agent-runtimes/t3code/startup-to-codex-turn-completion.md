# t3code 核心链路导读：启动 → 对话 → Codex 流 → 收尾

按源码调用顺序整理「服务启动 → 打开对话 → 接收 Codex 流 → 完成对话」的阅读路线。
行号以参考提交为准，只标注入口与关键判断，不逐行解释实现细节。

- 参考提交：`90a098bb4b5f22bb9178f1e4d129a0e09bedccbb`
- 源码根：`Reference/agent-runtimes/t3code/`
- 整理日期：2026-11-18
- 核验方式：静态阅读参考源码；未运行服务，未核对已安装版本是否同提交。

## 1. 先建立心智模型

T3 Code 是模块化单体，不是把模型推理搬进后端：Host 拥有工作区、Provider 凭据和执行进程，
Web / 桌面 / 移动端通过鉴权后的 WebSocket RPC 控制它。

| 概念 | 含义 | 生命周期归属 |
| --- | --- | --- |
| `AppThread` | 用户看到的会话 | Host 持久化 |
| `Run` | 一次用户可见的回合 | Host 持久化 |
| `RunAttempt` | 某次执行尝试（重启、steering 会产生新 attempt） | Host 持久化 |
| `ExecutionNode` | Run 内的工作节点（工具、审批、子代理） | Host 持久化 |
| `ProviderSession` | 活的 Provider 进程/运行时 | Host 进程内可释放 |
| `ProviderThread` | Provider 原生会话句柄（如 Codex `threadId`） | Host 持久化，进程可重建 |
| `ContextTransfer` / `ContextHandoff` | 分叉、切换 Provider 时的上下文交接 | Host 持久化 |

最重要的两条设计约束：

1. **App ID 为主，Provider ID 为引用。** 命令只认 App ID，适配器在边缘翻译成原生 ID。
2. **先记下决定，再执行外部动作。** 命令决策不碰 Provider / 文件系统；副作用由 outbox 在提交后执行。

因此 RPC 返回成功表示「意图已落库」，不表示回合跑完。

```text
command
  -> Orchestrator 决策出 events + effects
  -> EventSink 一个事务写入：事件、投影、命令回执、outbox
  -> 提交后才广播 / 唤醒 worker
  -> EffectWorker 调用 Provider
  -> Provider 事件归一化后再次写成领域事件
```

相关文档（源码内）：

- `docs/internals/overview.md`：所有权边界、持久化意图、回合完成与检查点。
- `docs/orchestration-v2/README.md`：V2 目标与不变量。
- `docs/orchestration-v2/core-graph-and-data-model.md`：实体与 `sequence` 游标。
- `docs/orchestration-v2/feature-lifecycles.md`：运行、审批、中断、恢复的各条生命周期。

## 2. 一张链路图

```mermaid
flowchart TD
  A["bin.ts 入口判定"] --> B["binMain.runCliCommand"]
  B --> C["cli/server.ts runServerCommand"]
  C --> D["server.ts runServer"]
  D --> E["runtimeLayer.layerProduction<br/>Orchestrator + EffectWorker + SessionManager"]
  D --> HTTP["HTTP 监听与路由装配"]
  E --> F["serverRuntimeStartup<br/>导入旧线程壳 → 恢复 → 安排 worker"]
  F --> READY["activation → 命令放行"]
  HTTP --> READY
  READY --> G["ws.ts GET /ws<br/>协议校验、鉴权与 RPC 装配"]

  G --> H["dispatchCommand / launchThread"]
  H --> I["ThreadMessageIntake"]
  I --> J["ThreadLaunchService.launch<br/>或 ThreadManagementService.dispatch"]
  J --> K["Orchestrator.dispatchWithReceipt<br/>KeyedLock 串行"]
  K --> L["dispatchOnce 产出 events + effects"]
  L --> M["EventSink.commitCommand<br/>一个事务写四件事"]
  M --> N["EffectWorker.runDaemon 认领 provider-turn.start"]
  N --> O["ProviderTurnStartService.start"]
  O --> P["ProviderSessionManager.open<br/>CodexAdapterV2.openSession"]
  P --> Q["spawn codex app-server<br/>turn/start"]
  Q --> R["通知 item/* + turn/completed"]
  R --> S["ProviderSessionManager.startEventPump"]
  S --> T["ProviderEventIngestor.ingestNormalized<br/>→ EventSink.write"]
  T --> U["RunExecutionService.consumeProviderEvents"]
  U --> V["turn.terminal → finalizeRootRun → run.updated"]
  V --> W["checkpoint.capture → RunFinalizationService"]
  T --> X["eventSink.stream → subscribeThread → 客户端"]
```

## 3. 服务启动

| 环节 | 位置 |
| --- | --- |
| 进程入口：SEA 打包与普通启动分流 | `apps/server/src/bin.ts:1-60` |
| CLI 快速路径后进主 CLI | `apps/server/src/binMain.ts:1-45` |
| `serve` / `start` 动态 import 服务端并注入配置 | `apps/server/src/cli/server.ts:19`（`runServerCommand`）、`:85`（`serveCommand`） |
| Layer 装配根 | `apps/server/src/server.ts:894`（`layerMakeServer`）、`:1362`（`runServer`） |
| 编排域总装 | `apps/server/src/server.ts:596` → `orchestration-v2/runtimeLayer.ts:389`（`layerProduction`） |
| 编排服务集合 | `orchestration-v2/runtimeLayer.ts:376`（`layer`） |
| 启动阶段顺序 | `apps/server/src/serverRuntimeStartup.ts:429-450` |
| 命令闸门（就绪前排队） | `serverRuntimeStartup.ts:110`（`enqueueCommand`） |
| 恢复阶段 | `serverRuntimeStartup.ts:553`（`recover`）、`:558`（`startEffectWorker`） |
| Effect 守护进程 | `orchestration-v2/EffectWorker.ts:1049`（`runDaemonWithOptions`）、`:1126` |
| 进程重启对账 | `orchestration-v2/ProviderRuntimeRecoveryService.ts:1102`（`reconcile`）、`:1252`（`recover`）、`:1189`（`prepareForShutdown`） |
| WebSocket 端点 | `apps/server/src/ws.ts:3583`（`HttpRouter.add` 注册 `"/ws"`）、`:3622-3650`（`RpcServer.make` + `layerWsRpc`） |
| RPC 处理器注册 | `ws.ts:1964`（`handlers`）、`:2287-2292`（`subscribeShell` / `subscribeThread`） |
| RPC 方法名契约 | `packages/contracts/src/orchestrationV2.ts:3821` |
| 事件 / 回执 / outbox 表 | `persistence/Migrations/OrchestrationV2/Foundation.ts:102` |

启动先补 V1 线程壳，再核对旧运行、恢复委派任务并安排 worker。worker fiber 等待 activation。启动协调器汇合 HTTP 监听与路由就绪，解除 activation，再放行新命令。

CLI 参数、Layer 依赖和就绪信号的详细说明见 [服务从进程入口到 RPC 就绪](process-entry-to-rpc-readiness.md)。该篇依据另一个本地检出提交，源码行号以各篇标注的版本为准。

`reconcile` 处理的是「进程没了但投影里还活着」的记录：把未完成运行结案、取消进程绑定的未决效应、
必要时重新投递。它**不会盲目重发**旧副作用，因为绑定了进程的效应无法安全重放。

## 4. Provider 装配与 Codex 进程

| 环节 | 位置 |
| --- | --- |
| 内置驱动清单（Codex 第一项） | `apps/server/src/provider/builtInDrivers.ts:33` |
| Codex 驱动创建适配器 | `provider/Drivers/CodexDriver.ts:241` |
| 适配器工厂 | `orchestration-v2/Adapters/CodexAdapterV2.ts:1831`（`createCodexAdapterV2`）、`:1908`（`makeCodexAdapterV2`） |
| app-server 进程工厂 | `CodexAdapterV2.ts:1756`（`layerAppServerClientFactory`）、`:1785`（`spawner.spawn`）、`:1812`（`CodexClient.layerChildProcess`） |
| 命令行拼装 | `CodexAdapterV2.ts:1576`（`makeCodexAppServerSpawnCommand`） |
| 会话打开 | `CodexAdapterV2.ts:1926`（`openSession`） |
| 适配器接口契约 | `packages/provider-core/src/server/ProviderAdapter.ts:698`（`ProviderAdapterV2SessionRuntime`）、`:742`（`startTurn`） |
| 适配器查找 | `orchestration-v2/ProviderAdapterRegistry.ts:62` |
| Codex 客户端包 | `packages/effect-codex-app-server/` |

三层边界要分清：**驱动**负责安装、凭据、快照与维护；**适配器**负责协议翻译；
**会话运行时**负责一次进程内的 `thread/turn` 交互。

## 5. 对话启动：发送 → 落库 → 起转

### 5.1 客户端

| 环节 | 位置 |
| --- | --- |
| 输入框发送 | `apps/web/src/components/chat/useComposerSend.ts:348`、`components/ChatView.tsx:478` |
| 构造命令 | `packages/client-runtime/src/operations/commands.ts:745`（`startThreadTurn`）、`:294`（`dispatch`） |
| 丢帧重发与超时 | `packages/client-runtime/src/operations/commands.ts:300-330`（同 `commandId` 重放，60 秒上限） |
| 订阅状态 | `packages/client-runtime/src/state/orchestration.ts:147-164` |

`startThreadTurn` 有两条分支：新会话走 `launchThread`，已有会话走 `message.dispatch`。
分支选择在 `commands.ts:745` 之后的 `bootstrap` / `prepareWorktree` 判断。

### 5.2 服务端接收

| 环节 | 位置 |
| --- | --- |
| RPC 入口 | `ws.ts:1965`（`dispatchCommand`）、`:2151`（`launchThread`） |
| 附件认领与转发 | `orchestration-v2/ThreadMessageIntake.ts:88`（`dispatchCommand`）、`:231`（`launchThread`） |
| 新线程首次启动 | `orchestration-v2/ThreadLaunchService.ts:1205`（`launch`）、`:1324`（`thread.create`）、`:1379-1383`（首条消息用 `defer_start`） |
| 线程命令转发 | `orchestration-v2/ThreadManagementService.ts:811`（`dispatch`） |

`defer_start` 是一个容易忽略的设计：线程创建和工作区准备还没完成时，先持久化消息与 Run，
但不投递 `provider-turn.start`。准备完成后由 `prepared-run.release` 补投
（`Orchestrator.ts:11909`）。这样刷新或崩溃不会丢掉「用户已经按下发送」这一事实。

### 5.3 决策层（纯决策，不做 I/O）

| 环节 | 位置 |
| --- | --- |
| 串行化分发入口 | `Orchestrator.ts:16166`（`dispatch: dispatchWithReceipt`） |
| 线程锁装配 | `Orchestrator.ts:15630`（`dispatchWithReceipt`）、`:15631`（`threadDispatch.withLock`）、`:15668`（`messageIntake.withLock`） |
| 幂等：先查回执 | `Orchestrator.ts:15349`（`dispatchWithReceiptEffect`） |
| 命令 → 事件计划 | `Orchestrator.ts:14867`（`dispatchOnce`） |
| 消息分支 | `Orchestrator.ts:15058`（`message.dispatch`） |
| 线程创建 | `Orchestrator.ts:3713`（`dispatchThreadCreate`） |
| 消息 → Run 的构造 | `Orchestrator.ts:6703`（`dispatchMessage`） |
| 产出起转 effect | `Orchestrator.ts:9318`、排队起转 `:3219`、准备完成 `:11909` |

锁的层级有明确顺序：父线程 → 子线程 → 侧边会话。`KeyedLock` 不可重入也不感知死锁，
所以代码里刻意避免嵌套反向获取。这是理解 `:15630` 那段分支的关键。

### 5.4 一个事务提交

| 环节 | 位置 |
| --- | --- |
| 命令提交（事件 + 投影 + 回执 + outbox） | `orchestration-v2/EventSink.ts:763`（`commitCommand`） |
| 投影逐条应用 | `EventSink.ts:412`（`applyStoredEvents`） |
| outbox 入队 | `EventSink.ts:509`、`:836` |
| 提交后广播 | `EventSink.ts:303`（`publishStoredEvents`） |
| 通用写入路径 | `EventSink.ts:467`（`writeEffect`）、`:1040`（`commitThenPublish`） |
| 事件追加 | `orchestration-v2/EventStore.ts:110` |
| 效应类型全集 | `orchestration-v2/EffectOutbox.ts:35-140` |
| 可重放 / 进程绑定效应 | `EffectOutbox.ts:142`、`:155` |

`PROCESS_BOUND_EFFECT_TYPES`（`:155`）就是「进程没了就不能重放」的清单：
起转、打断、steering、重启、运行期请求响应。恢复时要先作废这些效应，再按新状态重新发起。

## 6. 认领效应 → 打开会话 → 起 Codex 回合

| 环节 | 位置 |
| --- | --- |
| 守护循环 | `orchestration-v2/EffectWorker.ts:1049-1120`（默认 4 并发，30 秒槽位保护） |
| `provider-turn.start` 分支 | `EffectWorker.ts:238`；`startRun` 在 `:120` |
| 其他分支（对照用） | `EffectWorker.ts:161` continue、`:249` interrupt、`:329` steer、`:454` restart、`:498` runtime-request.respond、`:589` checkpoint.capture |
| 起转主体 | `orchestration-v2/ProviderTurnStartService.ts:475`（`start`） |
| 工作区租约 | `ProviderTurnStartService.ts:1975` |
| `starting` → `running` | `ProviderTurnStartService.ts:1757`（`writeIfRunCurrent`） |
| 上下文交接投递 | `ProviderTurnStartService.ts:1793`（`startWithHandoffs`） |
| 交给执行服务 | `ProviderTurnStartService.ts:1901`（`runExecution.startRootRun`） |
| 会话打开 | `orchestration-v2/ProviderSessionManager.ts:2982`（`open`） |
| 发送提示 | `CodexAdapterV2.ts:8050`（`startTurn`）、`:7526`（`startNativeTurn`）、`:7572`（`client.request` 发 `turn/start`） |
| 绑定原生回合 | `CodexAdapterV2.ts:2436`（`registerRootTurn`） |

`writeIfRunCurrent` 是防止「旧 attempt 覆盖新 attempt」的守卫：它把
`activeAttemptId` 与 `expectedStatus` 一起放进事务条件里。steering 重启后，
上一 attempt 迟到的写入会直接落空。

## 7. 接收 Codex 流

### 7.1 适配器出口

适配器只有一条事件出口，所有通知都转成归一化的 `ProviderAdapterV2Event`：

- `CodexAdapterV2.ts:2260`（`emitProviderEvent` → `Queue.offer(events, ...)`）
- `CodexAdapterV2.ts:1990`（`events` 队列即 `session.events`）

| Codex 通知 | 位置 | 产出 |
| --- | --- | --- |
| `item/agentMessage/delta` | `CodexAdapterV2.ts:4833` | 助手文本增量，先进入合并器 |
| `item/reasoning/*Delta` | `CodexAdapterV2.ts:4867-4872` | 推理摘要 / 正文增量 |
| `item/commandExecution/outputDelta` | `CodexAdapterV2.ts:4847` | 命令输出增量，绕过持久化直发 `CommandOutputHub` |
| `turn/started` | `CodexAdapterV2.ts:5074` | 绑定原生回合与投影上下文 |
| `item/started` | `CodexAdapterV2.ts:5351` | 工具、文件改动、子代理、MCP 调用等节点开始 |
| `item/completed` | `CodexAdapterV2.ts:5506` | 同上收尾 |
| `error` | `CodexAdapterV2.ts:5175` | 可重试 / 终局失败分类 |
| `turn/completed` | `CodexAdapterV2.ts:7288` | **唯一权威回合终点**，进 `finalizeCodexTurn`（`:6744`） |
| 终止事件外发 | `CodexAdapterV2.ts:6481`（`emitRootTerminal`） | `turn.terminal` |

为什么只认 `turn/completed`：`thread/status/changed` 可能先变 idle，
但 `turn/interrupt` 也是先返回请求、后到终态。若把「状态变 idle」当成完成，
会把还在收尾的回合提前结案。

### 7.2 会话层 → 归一化

| 环节 | 位置 |
| --- | --- |
| 事件泵 | `ProviderSessionManager.ts:2777`（`startEventPump`） |
| 分流（实时输出 / 建议直接下发） | `ProviderSessionManager.ts:2781-2860` |
| 归一化写库 | `ProviderSessionManager.ts:2878`（`ingestNormalized` 调用处）→ `ProviderEventIngestor.ts:746`（`ingestNormalized`） |
| 事件映射 | `ProviderEventIngestor.ts:529`（provider turn）、`:548`（node）、`:571`（message）、`:581`（turn item）、`:663`（terminal） |

三条写入守卫，对应不同的并发语义：

- `write`：无条件写入。
- `writeIfRunCurrent`：仅在「这个 Run 的这个 attempt 仍是当前」时写入。
- `writeIfProviderThreadOwner`：仅在「本进程仍是该原生线程所有者」时写入。

### 7.3 运行内消费

| 环节 | 位置 |
| --- | --- |
| 消费 Provider 事件 | `RunExecutionService.ts:1976`（`consumeProviderEvents`） |
| 事件路由（父子 / 子代理归属） | `RunExecutionService.ts:1669`（`routeEvent`） |
| 逐条 ingest | `RunExecutionService.ts:1863`（`ingestEvent`） |
| 助手文本分块 | `orchestration-v2/assistantStreaming.ts:159`、`:114`（800ms 空闲冲刷） |
| 文本增量合并 | `Adapters/ProviderTextDeltaCoalescer.ts:40` |

子代理的回合结束不会关闭父 Run，这一点在两层同时成立：

- 适配器只对根回合外发终止事件：`CodexAdapterV2.ts:7018`（子代理判据 `subagent === null`）。
- 编排层把子代理终态与父 Run 终态分开处理：`RunExecutionService.ts:199-200`（`childTurnsContinue`）、`:810`（级联结束子代理但不推进父 Run）。

## 8. 完成对话与收尾

| 环节 | 位置 |
| --- | --- |
| `turn.terminal` 触发收尾 | `RunExecutionService.ts:1963`（`finalizeRootRun` 调用）、`:1267`（`finalizeRootRun` 定义） |
| 终局事件批 | `RunExecutionService.ts:722`（`writeFinalRunEvents`） |
| 检查点 effect 入队 | `RunExecutionService.ts:855`（与终局事件同一事务） |
| 检查点执行 | `EffectWorker.ts:589` → `RunFinalizationService.ts:62` |
| 子代理不关闭父 Run | `RunExecutionService.ts:199-200`、`:810`；`CodexAdapterV2.ts:7018` |

一个必须注意的语义差异：

```ts
const persistedStatus =
  input.terminal.status === "completed" ? "waiting" : input.terminal.status;
```

`RunExecutionService.ts:820`。当 Provider 回合正常完成，持久化的 Run 状态是 **`waiting`**，
且 `completedAt` 置为 `null`；只有失败 / 中断 / 取消才写入真实终态与时间。
同时 `CommandPolicy.isActiveRun`（`CommandPolicy.ts:120`）把 `waiting` 计入活跃状态。

含义是：**「Provider 回合已结束」和「这个 Run 不再等待任何后续」是两件事。**
如果只按 `status === "completed"` 判断回合结束，会与 T3 的模型错位；要判断「还在等」应看活跃状态集合，
要判断「这一轮的输出已经收齐」应看根节点的终止事件。

## 9. 客户端如何接续（刷新不重复起跑）

| 环节 | 位置 |
| --- | --- |
| 线程订阅入口 | `ws.ts:897`（`subscribeOrchestrationV2Thread`） |
| 快照 → 历史 → live | `ws.ts:929`（`eventStreamFrom`）、`:1017-1020`（快照接 live）、`:1119-1122`（回放接 live） |
| 游标可回放判定 | `orchestration-v2/ShellStream.ts:54`（`canResumeShellFrom`）、`:86`（`loadShellUnlessResumable`） |
| live 事件合并 | `orchestration-v2/ThreadLiveEventCoalescer.ts:243` |
| 客户端带游标重连 | `packages/client-runtime/src/state/threads.ts:1096`（`afterSequence`）、`:1097`（`requestCompletionMarker`） |
| 事件保留与裁剪 | `orchestration-v2/ProjectionMaintenance.ts` |

续传规则（`ShellStream.ts:54`）：游标等于 high-water 时直接接着推；
落后但在保留窗口内（且未越过裁剪点、payload 未超预算）时回放；
否则改发快照。所以**事件日志不是可重建一切的真相源**，投影才是。

## 10. 建议阅读顺序

按这个顺序读，大约 60–90 分钟能建立完整地图：

1. `docs/internals/overview.md` + `docs/orchestration-v2/README.md` + `core-graph-and-data-model.md`。
2. `bin.ts` → `cli/server.ts` → `server.ts:894/1362` → `runtimeLayer.ts:389`：只看 Layer 合并关系。
3. `serverRuntimeStartup.ts:429-450` + `EffectWorker.ts:1049`：理解恢复先于放行、outbox 如何被消费。
4. `ws.ts:1965/2151` → `ThreadMessageIntake.ts:88` → `ThreadLaunchService.ts:1205`。
5. `Orchestrator.ts:16166 → 15349 → 14867 → 15058`：只读决策，重点看 `effects` 怎么填。
6. `EventSink.ts:763`：一个事务四件事；`EffectOutbox.ts:35-155`：效应种类与恢复策略。
7. `EffectWorker.ts:238` → `ProviderTurnStartService.ts:475 → 1757 → 1793 → 1901`。
8. `ProviderSessionManager.ts:2982/2777` → `CodexAdapterV2.ts:1926 → 8050 → 7572`。
9. `CodexAdapterV2.ts:4833/5351/5506/7288/6744`：通知到事件的映射。
10. `ProviderEventIngestor.ts:746` → `RunExecutionService.ts:1976 → 1267 → 722`。
11. `ws.ts:897` + `ShellStream.ts:54` + `state/threads.ts:1096`。

## 11. 可以借的边界（Workloom #5 最小切片）

借边界，不复制规模。首项只需保留：

| 必须保留 | 对应参考实现 |
| --- | --- |
| Host 拥有 `Thread → Run → Attempt` | `Orchestrator.ts:14867` 的事件计划 |
| 决定与副作用分离 | `EventSink.ts:763` + `EffectOutbox.ts:35` + `EffectWorker.ts:238` |
| 一个 Codex 适配器 | `CodexAdapterV2.ts:1926 / 8050 / 7288` |
| SQLite 持久化 | `Migrations/OrchestrationV2/Foundation.ts` |
| 独立于启动的回读路径 | `ws.ts:897` + `ShellStream.ts:54` |
| 刷新找回同一次运行 | `commands.ts` 的 `commandId` 幂等 + `dispatchWithReceiptEffect` 回执 |

先证明「刷新找回同一次运行，不产生第二次启动」，再单独验证 Host 中断恢复。

可以延后：完整执行图、多 Provider 实时切换、`provider-turn.steer/restart`、
PR 自动化、远程隧道、子代理唤醒、上下文交接预算。

## 12. 易错点清单

| 误解 | 实际情况 | 依据 |
| --- | --- | --- |
| RPC 成功 = 回合跑完 | 只表示意图已提交 | `EventSink.ts:763` |
| 事件日志可重建全部状态 | 旧事件会被裁剪，只能改发快照 | `ShellStream.ts:54`、`ProjectionMaintenance.ts` |
| `turn/completed` 之前的 idle 就是结束 | 只有 `turn/completed` 权威 | `CodexAdapterV2.ts:7288` |
| 子代理结束 = 父 Run 结束 | 子回合不关闭父 Run | `CodexAdapterV2.ts:7019`、`RunExecutionService.ts:199-200` |
| `run.status === "completed"` 表示收齐了 | 正常完成持久化为 `waiting` | `RunExecutionService.ts:820` |
| 中断请求返回 = 已中断 | 请求先确认，终态后到 | `feature-lifecycles.md`（Interruption） |
| 崩溃恢复重放所有未完成 effect | 进程绑定效应先作废再重新发起 | `EffectOutbox.ts:155`、`ProviderRuntimeRecoveryService.ts:1102` |
| Provider 原生 ID 可以当主键 | App ID 为主，原生 ID 只是引用 | `docs/orchestration-v2/README.md` 不变量 1 |

## 13. 本文的范围与限制

- 描述的是 `90a098bb4b` 的源码结构，不保证与已安装发行版一致。
- 行号会随上游变化；阅读时以符号名（函数名、常量名）定位，行号仅作起点。
- 未运行服务、未执行测试，因此不判断这些路径在当前环境是否可跑通。
- 未评估许可与再分发条件；引用与摘录前应查看 [许可快照](upstream-LICENSE)。
