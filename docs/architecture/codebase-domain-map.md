# 现行代码领域地图（As-Is）

> **状态声明**：本文档只描述**当前仓库已接线实现（As-Is）**的组合根、协议入口、事件恢复与数据写入边界，不代表尚未落地的目标架构。目标契约见 [00 架构总览](README.md) 与 `01`–`10` 专题，实时进度见 [ROADMAP.md](../../ROADMAP.md) 与 `pnpm pm:status`。

## 1. 组合根与进程拓扑

Workloom 当前由「一个桌面端（Web SPA + 可选 Electron 壳）+ 一个本机 Host（Node.js 24 + Effect Layer）」组成，依赖关系由共享契约包与驱动抽象包隔开：

| 运行节点 | 组合根 / 入口 | 装配的关键子系统 | 详细模块说明 |
| --- | --- | --- | --- |
| **Host 服务端** | [main.ts](../../apps/server/src/main.ts) → [host-program.ts](../../apps/server/src/host-program.ts) | 进程占用锁 `ownHostState`、受管子进程登记 `prepareProviderSpawner`、`SettingsService`、三驱动注册（Codex App Server / Pi RPC / Antigravity ACP）、`ProviderRegistry`、`HostStateDb`（`node:sqlite` + Drizzle）、`sqliteRuntimeStoresLayer`、`RuntimeHost`、`ThreadEventBus`、`createHttpTransportServer`（绑定 `127.0.0.1`） | [runtime/DOCUMENTATION.md](../../apps/server/src/runtime/DOCUMENTATION.md) · [providers/DOCUMENTATION.md](../../apps/server/src/providers/DOCUMENTATION.md) |
| **Electron 原生壳** | [main.mts](../../apps/desktop/electron/main.mts) · [preload.mts](../../apps/desktop/electron/preload.mts) | 启动并托管本机 Host（[host.mts](../../apps/desktop/electron/host.mts)）、静态资源协议（[protocol.mts](../../apps/desktop/electron/protocol.mts)）、窗口几何恢复（[geometry.mts](../../apps/desktop/electron/geometry.mts)）、原生菜单快捷键（[menus.mts](../../apps/desktop/electron/menus.mts)）、后台任务通知（[tasks.mts](../../apps/desktop/electron/tasks.mts)）与 `window.workloomDesktop` 预加载桥（[bridge.mts](../../apps/desktop/electron/bridge.mts)） | [apps/desktop/README.md](../../apps/desktop/README.md) |
| **桌面渲染前端** | [main.tsx](../../apps/desktop/src/main.tsx) → [router.tsx](../../apps/desktop/src/router.tsx) → [workbench-shell.tsx](../../apps/desktop/src/components/workbench/workbench-shell.tsx) | i18n 初始化、TanStack QueryClient、路由（`/` 挂载 `WorkbenchShell`，`/threads` 保留合法 `threadId`/`runId` 重定向回 `/`）、工作台壳层、对话与成员工作台、检查器、设置与用量弹窗 | [apps/desktop/src/DOCUMENTATION.md](../../apps/desktop/src/DOCUMENTATION.md) · [thread/DOCUMENTATION.md](../../apps/desktop/src/features/thread/DOCUMENTATION.md) |
| **共享跨端契约** | [packages/contracts/src/index.ts](../../packages/contracts/src/index.ts) | 浏览器安全、无 Effect/Node 依赖的 Zod + oRPC 线协议契约（`runtime/`、`provider/`、`workspace/`、`settings/`、`shared/`） | [packages/contracts/DOCUMENTATION.md](../../packages/contracts/DOCUMENTATION.md) |
| **驱动共享抽象** | [packages/provider-core/src/index.ts](../../packages/provider-core/src/index.ts) | 驱动/实例接口、能力快照、统一会话事件、工具归一化、Skill 扫描与宿主指令拼装（以及 `specs/*.tla` 形式化模型） | [01 技术栈](01-technology-stack.md) |

### 启动与首次派发

[Host 装配](../../apps/server/src/host-program.ts) → [运行恢复与后台消费](../../apps/server/src/runtime/runtime-host.ts) → [HTTP 监听及地址发布](../../apps/server/src/transport/http/http-server.ts)。消费可与监听交错；按 [02](02-runtime-and-providers.md#发送原生回合与中断恢复) 区分两种领取，查[本次派发](../../apps/server/src/runtime/run-dispatch.ts)而非用启动耗时推断工具已挂载。

### 从原消息查运行详情

[原消息或排队输入](../../apps/desktop/src/features/thread/live-run-inspection.tsx)与开发 CLI 走 HTTP；[含客户端的 Linux deb](01-technology-stack.md#本机客户端接入)走[独立连接](../../apps/server/src/transport/run-details/server.ts)；[MCP](../../apps/server/src/mcp/orchestration-handlers.ts)另绑定活动尝试。三者汇入[查询](../../apps/server/src/persistence/runtime/run-query.ts)，读取[业务事实与限期测量](11-facts.md)，不创建 Run。按[每页权限](11-observability.md#查询与运行详情)返回；[桌面](../../apps/desktop/src/features/thread/run-inspection.tsx)失权清空，返回原消息不重发。查看原成员不等于[父级读取结果](09-collaboration.md#消费与采纳)。

## 2. 按排障场景定位实现

### 运行与恢复

先核对[重试、重放与重连](../product/glossary.md#重试重放与重连)，再沿下表核对读写入口；目标设计见[02 运行契约](02-runtime-and-providers.md#领域对象与身份)与[09 编排总览](09-orchestrator.md#协作生命周期与消息游标流转)。

| 排障问题 | 源码追查路径 | 关键实现事实 |
| --- | --- | --- |
| **命令是否已受理？能否重放？** | [use-conversation-controller.ts](../../apps/desktop/src/features/thread/use-conversation-controller.ts) / [use-turn-retry.ts](../../apps/desktop/src/features/thread/use-turn-retry.ts) → [launch-thread.ts](../../apps/server/src/runtime/launch-thread.ts) / [send-message.ts](../../apps/server/src/runtime/send-message.ts) → [runtime-store.ts](../../apps/server/src/persistence/runtime/runtime-store.ts) | 固定 `local` 作用域 + `commandId` 查回执；同载荷返回原回执，异载荷报冲突。编辑器续发随草稿入 `localStorage`；显式重试新建输入并重验原点名，整组缺原名单时阻断。旧草稿的[首发交接](../../apps/desktop/src/features/thread/draft-store.ts)按受理输入的主预设 ID 和版本恢复基准，无法核对时提示改选。未确认命令按线程和原输入 ID 独立保存，刷新后重放原载荷。原载荷缺失时停下核查。 |
| **派发断线后怎样找回成员？** | [父级查账](../../apps/server/src/runtime/DOCUMENTATION.md#mcp-目标发现与结果读取) → [orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts) → [member-projection.ts](../../apps/server/src/persistence/runtime/member-projection.ts) | 原父线程用原请求键确认受理，按子线程认人，按任务和绑定 Run 找报告。查账不消费，空结果不排除在途。 |
| **切回线程跳到另一轮？** | [transcript-reader.tsx](../../apps/desktop/src/features/thread/transcript-reader.tsx) → [viewport-scroll-store.ts](../../apps/desktop/src/features/thread/viewport-scroll-store.ts) | 等目标页到达、长输入折叠后核对首个相交 Run 和相对偏移。阅读锚点不是 SSE 游标，见[复验记录](../work/m1.8-f7-reading-restore.md)。 |
| **排队、插话与取消谁说了算？** | [queue-store.ts](../../apps/server/src/persistence/runtime/queue-store.ts) → [execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts) → [attempt-control.ts](../../apps/server/src/runtime/attempt-control.ts) → [cancellation-store.ts](../../apps/server/src/persistence/runtime/cancellation-store.ts) | 单线程至多 1 个活跃 Run；插话送达未知标 `Runtime:OutcomeUnknown` 并暂停队列；取消投递 ACK 不等于原生终态。 |
| **成员在等谁？通知能否编辑？** | [delegation-workbench.tsx](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) → [orchestration-handlers.ts](../../apps/server/src/mcp/orchestration-handlers.ts) → [orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts) → [delegation-kernel.ts](../../apps/server/src/runtime/delegation-kernel.ts) → [child-decisions.ts](../../apps/server/src/runtime/child-decisions.ts) | 委派工具经会话令牌绑定活跃父 Run；审批禁代答且移除整会话/永久选项；父队列 `delegation_result` 拒绝普通编辑或提拔插话（409 `Runtime:QueueConflict`）；消费需同一父 Run 读取并成功。 |
| **断线或重启后如何恢复画面？** | [http-server.ts](../../apps/server/src/transport/http/http-server.ts) → [thread-event-bus.ts](../../apps/server/src/runtime/thread-event-bus.ts) / [live-stream-hub.ts](../../apps/server/src/runtime/live-stream-hub.ts) → [use-thread-stream.ts](../../apps/desktop/src/features/thread/use-thread-stream.ts) → [thread-store.ts](../../apps/desktop/src/features/thread/thread-store.ts) | 索引 SSE（`/api/threads/stream`）与单线程 SSE（`/api/threads/:threadId/stream`）分开订阅；按各自 `throughSeq` 补读，缺口或 `sync.resync_required` 触发重拉快照，不重发命令。重启续跑默认关闭（[ADR 0017](../decisions/0017-optional-restart-continuation.md)）。 |
| **目标驱动是否就绪或支持委派？** | [host-program.ts](../../apps/server/src/host-program.ts) → [provider-registry.ts](../../apps/server/src/providers/provider-registry.ts) → [policy-resolver.ts](../../apps/server/src/runtime/policy-resolver.ts) → `apps/server/src/providers/{codex,pi,antigravity}/` | 注册驱动不代表实例已登录、模型可用或支持只读禁写/MCP；每个 `(threadId, instanceId)` 独立记录 `thread_provider_bindings`。 |

### 设置与诊断

从[设置容器](../../apps/desktop/src/components/workbench/workbench-settings.tsx)与[前端设置说明](../../apps/desktop/src/DOCUMENTATION.md#设置与连接)经[设置契约](../../packages/contracts/src/settings/settings-contract.ts)进入[HTTP 路由](../../apps/server/src/transport/http/routers.ts)与[settings-service.ts](../../apps/server/src/settings/settings-service.ts)：

- `settings.get` 读取内存快照；`settings.reload` 重新读盘并发布新快照（损坏横幅与「系统与存储」重载走 `reload`，首次加载失败重试走 `get`）。
- `settings.update` 串行重读、校验后写临时文件再原子替换；文件损坏时发布诊断并拒绝写入，[server-settings.ts](../../apps/server/src/settings/server-settings.ts) 逐字段读取以保留可识别的有效值。
- `resetWorkbench` 与 `continueThreadsAfterRestart` 更新为两笔独立提交，无共同回滚边界；覆盖重置先校验损坏状态与原文并备份成功才替换。操作后果见[设置与恢复](../product/settings-and-recovery.md)。
- [storage.ts](../../apps/server/src/settings/storage.ts) 单独负责存储占用测量；侧栏与系统页共用 [useHostStatus](../../apps/desktop/src/features/host/api.ts) 判断连接状态，健康重取失败时不沿用上次在线结果。

### 归档与删除

[runtime-host.ts](../../apps/server/src/runtime/runtime-host.ts) 中，线程归档设置 `archivedAt`、取消关联委派并关闭空闲会话；恢复线程仅清除归档标记，不重启已取消委派。项目归档与线程归档各自独立。

[索引 SSE](../../apps/server/src/transport/http/http-server.ts) 首帧与增量均包含本机可写主线程的归档摘要，普通列表 API 仍排除归档和成员线程。[桌面索引](../../apps/desktop/src/features/thread/thread-index.ts)只从非归档项选择默认对话。撤回提示消失后可[搜索或筛选](../../apps/desktop/src/components/workbench/thread-sidebar.tsx)，与旧引用一样先只读回看。明确恢复时按原 ID 提交，不按标题匹配。

Host 另有独立的物理删除路径：[workspace-store.ts](../../apps/server/src/persistence/runtime/workspace-store.ts) 先封锁目标及直属子线程，Host 取消委派、关闭会话并回收执行资源，再事务删除记录（仍在清退时返回 `Workspace:Busy`）。该物理删除接口与[软归档目标](02-runtime-and-providers.md#项目选择与执行绑定)存在差异，不把接口直接当作产品入口。

## 3. 传输契约、事件流与数据写入入口

### 外部接口与传输入口

- **HTTP / oRPC 路由**：[http-server.ts](../../apps/server/src/transport/http/http-server.ts) 绑定 `127.0.0.1`，经 [write-guard.ts](../../apps/server/src/transport/http/write-guard.ts) 执行回环 Host 与来源守卫；[routers.ts](../../apps/server/src/transport/http/routers.ts) 实现 `threads`、`providers`、`projects`、`filesystem`、`settings`、`delegations` 全部 oRPC 契约。
- **非 oRPC 专用 HTTP 端点**：`/healthz`、线程索引 SSE `/api/threads/stream`、单线程增量/热流 SSE `/api/threads/:threadId/stream`、附件上传/下载（[attachments.ts](../../apps/server/src/transport/http/attachments.ts)）与受路径守卫保护的工作区文件访问（[workspace-files.ts](../../apps/server/src/transport/http/workspace-files.ts)）。
- **本地协作 MCP**：[orchestration-mcp-server.ts](../../apps/server/src/mcp/orchestration-mcp-server.ts) 暴露回环 MCP 端点，[mcp-session-registry.ts](../../apps/server/src/mcp/mcp-session-registry.ts) 管理按会话隔离的令牌，[orchestration-tools.ts](../../apps/server/src/mcp/orchestration-tools.ts) 与 [orchestration-handlers.ts](../../apps/server/src/mcp/orchestration-handlers.ts) 定义工具与调用鉴权；[会话配置](../../apps/server/src/mcp/mcp-session-registry.ts)区分底稿与协作父级范围。

### 持久化与权威写入方

本机数据分属四处，不存在跨介质原子事务：

| 存储位置 | 权威写入入口 | 持有的数据 | 恢复与安全约束 |
| --- | --- | --- | --- |
| **SQLite 主库 `host-state.db`**（`node:sqlite` + Drizzle，schema 见 [schema.ts](../../apps/server/src/persistence/runtime/schema.ts)） | [runtime-store.ts](../../apps/server/src/persistence/runtime/runtime-store.ts)（`command_receipts`、`thread_inputs`）、[queue-store.ts](../../apps/server/src/persistence/runtime/queue-store.ts)（队列操作）、[execution-store.ts](../../apps/server/src/persistence/runtime/execution-store.ts)（`runs`、`attempts`、`thread_provider_bindings`）、[cancellation-store.ts](../../apps/server/src/persistence/runtime/cancellation-store.ts)、[delegation-store.ts](../../apps/server/src/persistence/runtime/delegation-store.ts)（`delegations`、`delegation_audit_events`）、[workspace-store.ts](../../apps/server/src/persistence/runtime/workspace-store.ts)（`projects`、`worktree_slots`、`threads`）、[thread-events.ts](../../apps/server/src/persistence/runtime/thread-events.ts)（`thread_events`） | 线程/项目/槽位元数据、输入 `prompt`、回执、Run/Attempt、因果事件游标、委派绑定、结果正文 `result_body` 与审计 | [sqlite.ts](../../apps/server/src/persistence/sqlite.ts) 强制 WAL、`PRAGMA foreign_keys = ON`、`BEGIN IMMEDIATE` 写事务，并注册 `input_updated_payload` 触发器校验函数；高频流式文本 delta 不落库 |
| **Host 配置文件与附件目录** | [settings-service.ts](../../apps/server/src/settings/settings-service.ts) · [attachment-store.ts](../../apps/server/src/runtime/attachment-store.ts) | 全局/工作台/实例配置 JSON；两阶段上传的线程附件副本 | 配置原子替换并支持损坏保护；附件 `pending → claim` 后按存活线程保留，孤儿与超时残片定时清扫 |
| **Provider 原生会话与进程状态** | `apps/server/src/providers/{codex,pi,antigravity}/` · [provider-process-registry.ts](../../apps/server/src/process/provider-process-registry.ts) | 对话完整消息/工具记录与原生续接上下文；受管子进程 PID 与目录锁 | 原生历史归执行器维护；Host 重启时核对残留进程并阻断冲突目录自动续跑 |
| **前端客户端存储** | [draft-store.ts](../../apps/desktop/src/features/thread/draft-store.ts) · [ui-store.ts](../../apps/desktop/src/stores/ui-store.ts) · [right-panel-store.ts](../../apps/desktop/src/stores/right-panel-store.ts) · [i18n/start.ts](../../apps/desktop/src/i18n/start.ts) · [thread-store.ts](../../apps/desktop/src/features/thread/thread-store.ts) | `localStorage`：草稿与未确认续发请求、主题/语言/访问时间/分组折叠、按线程的右栏标签；内存 `threadViews`（QueryClient，保留最近活跃线程视图） | 仅客户端视图与编辑态；不充当运行终态或授权依据 |

## 4. 按目录反查领域职责

按单一职责划分目录边界，不依赖易过期的逐文件计数清单：

| 根目录 | 领域职责 | 关键入口与消费方 |
| --- | --- | --- |
| `packages/contracts/src/` | 跨端 Zod/oRPC 契约与错误信封 | [index.ts](../../packages/contracts/src/index.ts)；被 `apps/server` 与 `apps/desktop` 共同消费 |
| `packages/provider-core/src/` | 驱动抽象、能力快照、事件与工具归一化、Skill 扫描 | [index.ts](../../packages/provider-core/src/index.ts)；被 `apps/server/src/providers/` 消费 |
| `apps/server/src/transport/http/` | 回环 HTTP、oRPC、SSE、写守卫与文件/附件端点 | [http-server.ts](../../apps/server/src/transport/http/http-server.ts) · [routers.ts](../../apps/server/src/transport/http/routers.ts) |
| `apps/server/src/runtime/` | 线程/队列/Run/Attempt 编排、策略、委派内核、Git 与工作区文件守卫 | [runtime-host.ts](../../apps/server/src/runtime/runtime-host.ts) · [run-executor.ts](../../apps/server/src/runtime/run-executor.ts) · [orchestration-facade.ts](../../apps/server/src/runtime/orchestration-facade.ts) · [workspace-git.ts](../../apps/server/src/runtime/workspace-git.ts) |
| `apps/server/src/mcp/` | Host 本地协作 MCP Server 与 分会话鉴权 | [orchestration-mcp-server.ts](../../apps/server/src/mcp/orchestration-mcp-server.ts) · [orchestration-tools.ts](../../apps/server/src/mcp/orchestration-tools.ts) |
| `apps/server/src/persistence/` | SQLite 连接、Schema、迁移与领域仓储实现 | [sqlite.ts](../../apps/server/src/persistence/sqlite.ts) · [schema.ts](../../apps/server/src/persistence/runtime/schema.ts) · `apps/server/drizzle/` |
| `apps/server/src/providers/` + `process/` | Codex / Pi RPC / Antigravity ACP 适配、实例注册与子进程托管 | [provider-registry.ts](../../apps/server/src/providers/provider-registry.ts) · [provider-process-registry.ts](../../apps/server/src/process/provider-process-registry.ts) |
| `apps/server/src/settings/` | Host 配置文件读写、诊断与存储统计 | [settings-service.ts](../../apps/server/src/settings/settings-service.ts) · [storage.ts](../../apps/server/src/settings/storage.ts) |
| `apps/desktop/electron/` | Electron 原生壳、菜单、Host 托管与通知桥 | [main.mts](../../apps/desktop/electron/main.mts) · [preload.mts](../../apps/desktop/electron/preload.mts) |
| `apps/desktop/src/api/` | oRPC 客户端、Query 配置与错误文案映射 | [orpc-client.ts](../../apps/desktop/src/api/orpc-client.ts) |
| `apps/desktop/src/`（其余目录） | 路由、工作台壳、对话流、成员协作、检查器、设置与用量界面 | [workbench-shell.tsx](../../apps/desktop/src/components/workbench/workbench-shell.tsx) · [Threads.tsx](../../apps/desktop/src/features/thread/Threads.tsx) · [managed-conversation.tsx](../../apps/desktop/src/components/workbench/managed-conversation.tsx) |
| `ui-design/` + `apps/desktop/src/stories/` | Loom Atelier 设计真源、同构 Story、`Design-Only` 前瞻稿与 Logic Studio 剧本 | [DESIGN.md](../../ui-design/DESIGN.md) · [ui-design/README.md](../../ui-design/README.md) |
| `scripts/` | 开发联调、仓库约定门禁、交付流、本地 PM 管道与 Skill 路由 | `scripts/check-fast.mts` · `scripts/pm/` · `scripts/delivery.mts` · `scripts/ui-inspect.mts` |

静态依赖方向门禁由 [check-repo-conventions.mts](../../scripts/check-repo-conventions.mts) 执行（C7/C11/C22/C25），具体规则见 [01 技术栈 · 项目检查协议与实现归属](01-technology-stack.md#项目检查协议与实现归属)。
