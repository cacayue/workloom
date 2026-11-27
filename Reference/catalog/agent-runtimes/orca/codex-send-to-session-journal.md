# Orca Codex 结构化会话从发送到 journal

- 源码提交：`69f26c40c9a208cba07e1c3228c7064d8848d371`。
- 源码根：[Orca](../../../agent-runtimes/orca/)。锚点以该目录为根。

Orca 把一次聊天发送拆成三个可观察阶段。宿主先受理并记录提交，适配器再把输入交给 Codex，最后根据原生通知确认回合边界。Orca 会话、Codex 原生线程、客户端消息和原生回合各有身份。适配器持有活跃会话和进程连接，SQLite journal 则保存可回读的提交与对话状态。

```mermaid
flowchart LR
  A[agentSession.send] --> H[宿主受理并记录提交]
  H --> D[准备交接与适配器 dispatch]
  D --> C[Codex App Server]
  C --> T[原生线程和回合]
  T --> E[原生通知与请求]
  E --> J[翻译并写入 SQLite journal]
  J --> S[history 与 subscribe]
```

## 受理与交接

| 环节 | 源码锚点 |
| --- | --- |
| 注册工作区权限下的发送 RPC | `src/main/runtime/rpc/methods/structured-sessions/structured-agent-session.ts:107`（`agentSession.send`） |
| 宿主检查会话可用性，运行发送 mutation 并交给受理逻辑 | `src/main/native-chat/agent-session-wire/operations/structured-agent-session-host-mutations.ts:60`（`sendStructuredAgentSessionTurn`） |
| 根据已记录的提交读取消息、判断当前回合并准备交接。命令消息有专门路径 | `src/main/native-chat/agent-session-wire/delivery/structured-agent-session-handover.ts:43`（`beginSubmissionHandover`） |

交接先以 `prepareHandover` 写入所需记录，再调用适配器。命令分支、排队输入和既有回合的接续由宿主与适配器共同判断。客户端操作 ID 关联提交，回合确认需要后续原生证据。

## 进程、线程与回合

| 环节 | 源码锚点 |
| --- | --- |
| 运行时注册表选择各 Agent 对应的实现 | `src/main/runtime/agent-session/installation/structured-agent-runtime-registrations.ts:237`（`STRUCTURED_AGENT_RUNTIME_REGISTRATIONS`） |
| Codex 适配器持有会话、获取资源和清理逻辑 | `src/main/codex/structured/session-lifecycle/codex-structured-session-adapter.ts:55`（`CodexStructuredSessionAdapter`） |
| 打开结构化会话 | `src/main/codex/structured/session-lifecycle/codex-structured-session-start.ts:68`（`openCodexStructuredSession`） |
| 打开 App Server 连接，启动托管子进程并执行初始化握手 | `src/main/codex/app-server/codex-app-server-connection.ts:284`（`openCodexAppServerConnection`） |
| 调用 `thread/start` 或 `thread/resume` 准备原生线程 | `src/main/codex/structured/threads/codex-structured-thread-open.ts:72`（`openCodexThread`） |
| 适配器分发输入，委派给 Codex 回合逻辑 | `src/main/codex/structured/session-lifecycle/codex-structured-session-adapter.ts:240`（`dispatch`） |
| 处理回合分发，启动新回合或尝试向活跃回合追加输入 | `src/main/codex/structured/turns/codex-structured-turn-start.ts:219`（`dispatchCodexTurn`） |
| 写入 `turn/start` 前预先准备关联信息，处理回复与通知交错 | `src/main/codex/structured/turns/codex-structured-turn-start.ts:26`（`startCodexTurn`） |

这里的外部副作用从 App Server 进程启动和协议写入开始。输入准备和交接检查位于协议写入之前。回合关联要覆盖一种时序：`turn/started` 或消息回显可能早于请求回复。

## 事件、事务与回读

| 环节 | 源码锚点 |
| --- | --- |
| 把 Codex 通知及请求翻译为 journal 接收的条目与回合变化 | `src/main/codex/structured/journal/codex-structured-journal-translation.ts:28`（`createCodexJournalTranslator`） |
| 处理回合结束，统一回合边界处理 | `src/main/codex/structured/journal/codex-structured-journal-translation-turn-boundaries.ts:163`（`complete`） |
| 通过 SQLite 批次写入并提交 | `src/main/native-chat/agent-session-journal/journal-sql-batch.ts:36`（`JournalSqlBatch`） |
| 事务提交后发布 journal 更新 | `src/main/native-chat/agent-session-journal/journal-sql-store.ts:150`（`COMMIT`） |
| 客户端历史回读 | `src/main/runtime/rpc/methods/structured-sessions/structured-agent-session.ts:166`（`agentSession.history`） |
| 客户端订阅 | `src/main/runtime/rpc/methods/structured-sessions/subscriptions/structured-agent-session-subscribe-method.ts:16`（`STRUCTURED_AGENT_SESSION_SUBSCRIBE_METHOD`） |

一次 Codex 调用跨越多个持久化阶段。提交记录和交接先经过宿主写入，原生输出异步回到 journal，写入批次提交后再发布。遇到运行错误时，翻译器可以先记录错误条目，随后由 `turn/completed` 结算该回合。

## 与 t3code 的对应关系

| 职责 | Orca | t3code |
| --- | --- | --- |
| Provider 装配 | 运行时注册表选择结构化会话适配器 | `ProviderDriver.create` 创建包含多类能力的 `ProviderInstance` |
| 会话和协议 | `CodexStructuredSessionAdapter` 持有会话并通过 App Server 连接调用 Codex | `ProviderAdapterV2` 定义接口，`ProviderSessionManager` 托管会话，Codex 适配器实现协议 |
| 输入与收尾 | 已受理提交 → handover → dispatch → 回合边界 | 会话线程准备 → `startTurn` → `turn.terminal` |
| 事件发布 | Codex 翻译器 → SQLite journal → 历史与订阅 | 统一适配器事件 → 会话事件泵 → 编排层入库 |

[t3code provider-core 导读](../t3code/provider-core-configuration-to-turn-events.md)

## 阅读顺序与易错点

1. 从发送 RPC 跟到宿主 mutation 和 handover，区分受理、交接与回合完成。
2. 从适配器跟到线程打开与回合分发。排查回合关联时同时检查请求回复和原生通知的先后顺序。
3. 从翻译器跟到回合边界与 journal。客户看到错误条目时，继续核对是否已有对应的回合终态。

## 范围与限制

本文静态跟读 Codex 结构化聊天主链。终端模式、其他 Provider、远程路由、发布版本和运行行为留在本文范围之外。
