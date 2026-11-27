# T3 Code provider-core 从实例配置到回合事件

- 源码提交：`2d558c4dad93f59cd03b5c3c9b3372555a503c84`，与[参考条目](README.md)登记的提交不同。
- 源码根：[t3code](../../../agent-runtimes/t3code/)。下文锚点以此目录为根。
- 整理日期：2026-11-20。

## 架构与生命周期

`provider-core` 提供客户端元数据、服务端运行契约和跨 Provider 的公共实现。客户端注册表按 `driverKind` 组织展示定义。服务端以 `instanceId` 标识已配置实例，实例提供快照、编排适配器和辅助文本生成。适配器打开带 `Scope` 的会话，会话运行时在原生线程上执行回合并输出事件。

```mermaid
flowchart LR
  C[客户端定义] --> U[设置与模型展示]
  D[实例配置] --> F[Driver.create]
  F --> I[ProviderInstance]
  I --> S[健康、模型和用量快照]
  I --> G[辅助文本生成]
  I --> A[编排适配器]
  A --> O[打开会话]
  O --> T[创建或恢复线程]
  T --> R[启动回合]
  R --> N[Provider 原生协议]
  N --> E[统一事件流]
  E --> P[会话事件泵]
  P --> W[回合执行与事件入库]
```

## 配置与实例创建

| 环节 | 位置 |
| --- | --- |
| 定义图标、设置 schema、环境字段和展示规则 | `packages/provider-core/src/client.ts:35`（`ProviderClientDefinition`） |
| 按驱动类型建索引，拒绝重复类型 | `packages/provider-core/src/client.ts:64`（`makeProviderClientRegistry`） |
| 逐个注册客户端定义 | `packages/client-runtime/src/providerClients.ts:30`（`providerClients`） |
| 接收配置及解析后的环境，创建实例 | `packages/provider-core/src/server/driver.ts:117`（`ProviderDriver`） |
| 暴露快照、编排适配器、文本生成和可选认证 | `packages/provider-core/src/server/driver.ts:41`（`ProviderInstance`） |
| 为实例注入宿主设置、路径、凭据和后台工作控制 | `packages/provider-core/src/server/ProviderHost.ts:32`（`ProviderHost`） |

## 会话与回合

| 环节 | 位置 |
| --- | --- |
| 定义能力查询、模型选择迁移计划和会话打开契约 | `packages/provider-core/src/server/ProviderAdapter.ts:811`（`ProviderAdapterV2`） |
| 定义会话运行时的 `ensureThread`、`resumeThread`、审批响应与事件接口 | `packages/provider-core/src/server/ProviderAdapter.ts:698`（`ProviderAdapterV2SessionRuntime`） |
| Codex 实现会话打开，接入原生客户端 | `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts:1927`（`openSession`） |
| 启动或恢复回合，结果由后续事件表示 | `packages/provider-core/src/server/ProviderAdapter.ts:742`（`startTurn`） |
| Codex 将回合输入交给原生协议 | `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts:8094`（`startTurn`） |

选择迁移计划与原生调用是两个接口。前者返回处理方案，后者在会话运行时上执行。会话管理器打开会话时为其分配独立的 `Scope`，让运行时资源随会话释放。

## 事件回传与持久化

| 环节 | 位置 |
| --- | --- |
| 定义统一事件联合类型 | `packages/provider-core/src/server/ProviderAdapter.ts:83`（`ProviderAdapterV2Event`） |
| Codex 接收原生完成通知 | `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts:7304`（`turn/completed`） |
| 会话事件泵消费适配器流，更新活动状态，并分发事件 | `apps/server/src/orchestration-v2/ProviderSessionManager.ts:2777`（`startEventPump`） |
| 编排层接收统一事件并进入持久化路径 | `apps/server/src/orchestration-v2/ProviderEventIngestor.ts:746`（`ingestNormalized`） |

回合启动与回合完成之间隔着异步事件流。回合执行层可以通过会话管理器获得独立订阅，会话级更新也可以由事件泵直接处理。实时命令输出走独立的实时路径。持久化事务归服务端编排层管理，本文跟读到事件入库入口。

## 并行链路

| 链路 | 位置 |
| --- | --- |
| 状态刷新：读取设置 → 按需求启动探测 → 更新快照 → PubSub 发布。首次检查可等待服务器就绪 | `packages/provider-core/src/server/managedProvider.ts:47`（`makeManagedServerProvider`） |
| 辅助生成：构造提示词和输出要求 → 调用 Provider Runner → 清理结果 | `packages/provider-core/src/server/textGenerationOperations.ts:87`（`fromRunner`） |
| 后台续接：生产者发送续接意图 → 内存队列 → worker 取出请求 | `packages/provider-core/src/server/ProviderContinuationRequests.ts:38`（`ProviderContinuationRequests`） |

## 逐文件职责

以下覆盖 `src` 下全部 46 个非测试 TypeScript 文件。包级导出由 [package.json](../../../agent-runtimes/t3code/packages/provider-core/package.json) 声明。

### 客户端、实例与运行契约

| 文件 | 职责 |
| --- | --- |
| `client.ts` | 定义客户端元数据、设置字段和按驱动类型查找的注册表。 |
| `modelShortName.ts` | 根据模型家族前缀等规则生成显示短名。 |
| `server/driver.ts` | 定义 Driver 工厂、实例能力、工作区快照与续接身份。 |
| `server/adapterDriver.ts` | 定义编排适配器工厂和创建错误。 |
| `server/ProviderAdapter.ts` | 定义运行策略、事件、错误，以及会话、线程与回合操作。 |
| `server/ProviderHost.ts` | 定义宿主向 Provider 提供的设置、路径、凭据和后台能力。 |
| `server/instanceEnvironment.ts` | 合并实例环境变量配置。 |
| `server/instanceIdentity.ts` | 将实例身份和展示属性附加到 Provider 数据。 |
| `server/selectionTransition.ts` | 规划模型选择变化及其对原生线程的影响。 |
| `server/IdAllocator.ts` | 定义编排对象 ID 分配和派生服务。 |
| `server/randomUuid.ts` | 生成随机 UUID v4。 |

### 探测、维护、认证与用量

| 文件 | 职责 |
| --- | --- |
| `server/managedProvider.ts` | 协调快照、刷新并发、配置订阅、首次探测和周期检查。 |
| `server/snapshot.ts` | 定义托管快照的读取、刷新、变更流和用量报告。 |
| `server/snapshotSettings.ts` | 构造快照设置来源并判断相关配置是否变化。 |
| `server/snapshotProbe.ts` | 提供 CLI 探测、超时和命令缺失识别工具。 |
| `server/ModelCatalog.ts` | 表达模型目录，分类匹配的模型并应用默认项。 |
| `server/maintenance.ts` | 定义安装、更新等维护能力和命令动作。 |
| `server/maintenanceResolver.ts` | 根据安装来源与工具环境解析维护动作。 |
| `server/ProviderLatestVersions.ts` | 提供最新版本查询服务。 |
| `server/auth.ts` | 定义实例认证控制器。 |
| `server/providerAuthFlow.ts` | 封装认证流程状态和执行上下文。 |
| `server/usage.ts` | 提供用量记录、Token 计数及聚合基础能力。 |
| `server/usageLimits.ts` | 规范化配额状态并合并探测与运行时更新。 |
| `server/errors.ts` | 定义 Driver 和凭据操作的类型化错误。 |
| `server/collectStreamText.ts` | 收集字节流并解码 UTF-8 文本。 |
| `server/pathExpansion.ts` | 展开用户主目录路径与变量。 |
| `server/processGroup.ts` | 为子进程生命周期提供进程组信号工具。 |

### 运行协作、事件与提示词

| 文件 | 职责 |
| --- | --- |
| `server/ProviderContinuationRequests.ts` | 提供后台工作续接请求的生产和消费接口。 |
| `server/notification.ts` | 将后台工作报告构造成通知及回合条目。 |
| `server/subagentProjection.ts` | 从委派工作生成子线程、对话产物与任务结果。 |
| `server/failure.ts` | 统一失败信息及回合条目，并提供重试预算规则。 |
| `server/handoffBudget.ts` | 根据原生上下文用量、附件和文本估算交接预算。 |
| `server/McpProviderSessions.ts` | 管理 Provider 关联的 MCP 会话配置与生命周期。 |
| `server/mcpSession.ts` | 定义 MCP 会话配置、工具暴露请求头与设备环境注入。 |
| `server/mcpToolPresentation.ts` | 规范化 MCP 工具展示的文本、URL 和元数据。 |
| `server/attachmentPrompt.ts` | 识别原生图片附件，将可引用的附件路径组装进消息。 |
| `server/runtimeInstructions.ts` | 组装通用运行指令，例如 PR 链接格式。 |
| `server/orchestrationInstructions.ts` | 组装编排与工具指令，并维护 ACP 提示词注入状态。 |
| `server/ProviderEventLoggers.ts` | 定义 Provider 事件的 NDJSON 日志接口和空实现。 |
| `server/nativeProtocolLogging.ts` | 提取原生协议方法和负载结构摘要。 |

### 辅助文本生成

| 文件 | 职责 |
| --- | --- |
| `server/textGeneration.ts` | 定义辅助生成的操作、输入和输出。 |
| `server/textGenerationOperations.ts` | 通过通用 Runner 派发操作，解码并清理结果。 |
| `server/textGenerationPolicy.ts` | 表达辅助生成策略。 |
| `server/textGenerationPrompts.ts` | 按操作构造提示词和结构化输出要求。 |
| `server/textGenerationUtils.ts` | 提供 JSON Schema、截断、输出清理与 CLI 错误规范化工具。 |
| `server/threadTitleContext.ts` | 截断并格式化线程标题所需的对话上下文。 |

## 阅读顺序与易错点

1. 先读客户端定义与实例契约，区分 `driverKind`、`instanceId`、会话和线程的归属。
2. 跟读会话运行时与 Codex 回合启动。`startTurn` 返回 `void`，终态由适配器通过事件报告。适配器可提供单消费者流，会话管理器才提供独立订阅的广播能力。
3. 沿原生完成通知进入会话事件泵与入库入口。排查实时命令输出时，从事件泵的 `command_output.delta` 分支继续跟读。
4. 排查 Provider 可用性时跟读托管快照。排查后台续接时确认生产者和 worker 是否共享实际 Layer，默认 `Context.Reference` 会丢弃请求。

## 范围与限制

本文依据指定提交静态阅读。运行行为、发行版差异与许可评估留在本导读范围之外。
