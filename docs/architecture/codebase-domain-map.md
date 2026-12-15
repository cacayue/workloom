# 代码库 MECE 领域、功能与模块全景图

> **状态声明**：本文档描述**当前实现（As-Is）**，基于仓库源码静态盘点生成，不代表尚未落地的目标架构。目标架构请阅[架构总览](README.md)及 `01`–`10` 专题文档。

## 运行与恢复

先看[重试、重放与重连](../product/glossary.md#重试重放与重连)。下表按症状定位当前实现；目标分别见[运行契约](02-runtime-and-providers.md#领域对象与身份)与[协作生命周期](09-orchestrator.md#协作生命周期与消息游标流转)。

| 问题 | 从哪里查 | 关键判断 |
|---|---|---|
| 命令是否已受理？ | [桌面冻结请求](../../apps/desktop/src/features/thread/DOCUMENTATION.md) → [Host 命令仓储](../../apps/server/src/persistence/runtime/runtime-store.ts) → [执行仓储](../../apps/server/src/persistence/runtime/execution-store.ts) | 同一命令重放查原回执；同键异载荷冲突。新输入可排队，Run 由 Host 调度，Attempt 记录具体派发。取消送达不等于原生终态 |
| 成员在等谁？ | [成员工作台](../../apps/desktop/src/components/workbench/delegation-workbench.tsx) → [MCP](../../apps/server/src/mcp/orchestration-handlers.ts) → [运行时委派说明](../../apps/server/src/runtime/DOCUMENTATION.md#共享工作区委派) | 区分原请求、父级投影与结果消费。反例见[同号请求与重放](../work/m1.7-f3d-child-decisions.md) |
| 断线后如何恢复？ | [Host 事件与快照](../../apps/server/src/runtime/DOCUMENTATION.md#不能破坏的约束) → [父子订阅](../../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复) | 线程各自续读。Host 重启另查[原生历史与恢复](../decisions/0013-t3-restart-recovery-and-process-cleanup.md)，订阅补读不会重发；符合条件的自动续跑是新输入 |
| 目标驱动是否可用？ | [默认装配](../../apps/server/src/host-program.ts) → [驱动与实例](../../apps/server/src/providers/DOCUMENTATION.md) → [委派能力](09-subagent-matrix.md) | 注册不保证实例登录、目标可用或支持委派。对照 [Pi](../work/m1.6-pi-rpc-driver.md) 与 [Antigravity](../work/m1.6-antigravity-acp-driver.md) 接入记录 |

变更受理、派发或游标语义时，Host 作者核对契约、写入方与恢复条件，桌面作者核对直接消费者。两端同步相邻模块说明及受影响的导航；验证时对照原失败路径和候选读回。

### 设置与诊断

从[设置页当前分区与回调](../../apps/desktop/src/DOCUMENTATION.md#设置与连接)经[契约](../../packages/contracts/DOCUMENTATION.md#按动作查报文)追到[路由](../../apps/server/src/transport/http/routers.ts)和[设置服务](../../apps/server/src/settings/settings-service.ts)。`get` 取内存快照；`reload` 重新读盘并发布。不能从同名按钮推断是哪一种。

- `update` 串行重读、校验，写临时文件再替换，之后发布快照。损坏时发布诊断并拒写。[逐字段读取](../../apps/server/src/settings/server-settings.ts)可以保留部分有效值。
- `resetWorkbench` 只提交工作台偏好；续跑开关由客户端按需另发更新。这两笔没有共同回滚边界。覆盖重置另检查损坏状态与原文，备份成功才替换整份配置。见[用户选择与读回](../product/settings-and-recovery.md)。
- [存储测量](../../apps/server/src/settings/storage.ts)与配置写入分开；测量中、缺失、不可用都不能按零字节解读。在线状态分歧先比对同一健康查询的错误与缓存。

### 归档与删除

[线程操作](../../apps/server/src/runtime/runtime-host.ts)中，归档设置标记、取消相关委派并关闭空闲会话。恢复线程只移除归档状态，不重派成员。项目恢复与线程恢复是两条路径。[引用回看](../../apps/desktop/src/features/thread/Threads.tsx)可只读，不能证明[常规列表](../../apps/desktop/src/features/thread/thread-index.ts)有长期自助恢复入口。

另有独立的物理删除路径：[仓储](../../apps/server/src/persistence/runtime/workspace-store.ts)先封锁目标和直属子线程，Host 取消委派、关闭会话并清退执行资源，再由事务删除关联记录。遇到 `Workspace:Busy` 先核对仍在清退的任务；列表消失不能证明删除完成。该路径与[软归档目标](02-runtime-and-providers.md#项目选择与执行绑定)存在差异，不把接口当作用户入口。待产品和架构负责人裁决，见[扩展工作项](../work/m1.8-f8-guidance-extension.md)。

## 1. 盘点范围与 MECE 划分原则

- **纳入范围**：`packages/contracts/src`、`packages/provider-core/src`、`apps/server/src`、`apps/server/scripts`、`apps/desktop/src`、`apps/desktop/electron`、`apps/desktop/.storybook`、`ui-design/`、`scripts/`。
- **排除范围（非自有运行源码）**：外部参考库 `Reference/` 与 `SourceProject/`、构建产物与依赖目录（`dist/`、`storybook-static/`、`node_modules/`）、本地运行缓存与证据目录（`.local/`、`artifacts/`）。
- **MECE 约束**：
  - **相互独立（Mutually Exclusive）**：按系统正交职责切分为 **2 大板块、9 个一级领域（D1–D9）** 与下列二级功能组；任意源码文件仅归属唯一主领域与功能组，交叉引用不重复计数。
  - **查阅口径**：按职责列出代表入口，不从目录归属推断逐文件覆盖或上线率。场景分类与实页接线分别查证。

## 2. 顶层领域总览矩阵

| 板块 | 编号 | 一级领域 | 核心职责边界 | 主要代码归属 |
| --- | --- | --- | --- | --- |
| **产品运行** | **D1** | 跨端契约与通信协议域 | 跨端类型、Zod/oRPC 契约、错误信封、HTTP/SSE 接入与前端客户端 | `packages/contracts/src`、`apps/server/src/shared`、`apps/server/src/transport/http`、`apps/desktop/src/api` |
| **产品运行** | **D2** | 线程运行时与执行调度域 | Thread 生命周期、输入队列、Run/Attempt 状态机、策略裁决、实时事件流与恢复 | `apps/server/src/main.ts`、`apps/server/src/runtime`（执行核心） |
| **产品运行** | **D3** | 运行态持久化存储域 | 本机 SQLite (`host-state.db`) 引擎、Schema、触发器校验、迁移与仓储实现 | `apps/server/src/persistence`、`apps/server/scripts` |
| **产品运行** | **D4** | Provider 抽象与驱动托管域 | 无关具体模型的 Provider 抽象、实例注册、多驱动协议适配与子进程托管 | `packages/provider-core/src`、`apps/server/src/providers`、`apps/server/src/process` |
| **产品运行** | **D5** | 工作区、Git 与文件系统域 | 项目管理、Git 分支/概览/Diff、隔离 Worktree 槽位、目录浏览与路径安全守卫 | `apps/server/src/runtime`（`workspace*`、`filesystem`） |
| **产品运行** | **D6** | 宿主设置与配置管理域 | 全局设置读写、校验、持久化、重载与恢复默认 | `apps/server/src/settings` |
| **产品运行** | **D7** | 桌面端工作台与交互界面域 | React SPA 路由、状态库、i18n、UI 原语、工作台壳、对话流、检查器与设置中心 | `apps/desktop/src`（除 `api/` 与 `stories/`） |
| **设计支撑** | **D8** | 设计系统、Story 与剧本域 | 设计 Token 真源、Storybook 评审（含运行态与设计态）、Logic Studio 剧本与离屏验收 | `ui-design/`、`apps/desktop/.storybook`、`apps/desktop/src/stories`、`scripts/{design-tokens,storyboard-*,ui-inspect*}.mts` |
| **工程治理** | **D9** | 工程治理、交付与本地 PM 域 | 本地联调、规范门禁、代码度量、分支交付、本地 PM 流水线与 Agent 技能路由同步 | `scripts/`（其余治理、交付、PM 与技能脚本） |

---

## 3. 产品运行代码（D1–D7）

### D1 · 跨端契约与通信协议域

> 边界：定义前后端线协议、统一错误码、传输层路由与客户端适配；不承载具体业务状态机。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F1.1** | 共享原语、错误码与后端端口抽象 | `packages/contracts/src/shared/{primitives,error,health}.ts`<br>`apps/server/src/shared/{runtime-errors,send-receipt}.ts`<br>`apps/server/src/shared/ports/{runtime-stores,thread-event-source}.ts` | 定义 `IsoDateTime` / `ProjectId`、`RUNTIME_ERROR_CODES`、`errorEnvelopeSchema`、健康检查契约及后端存储/事件源端口接口。 |
| **F1.2** | 领域 oRPC / Zod 线协议契约 | `packages/contracts/src/index.ts`<br>`packages/contracts/src/runtime/*`（13 个模块）<br>`packages/contracts/src/provider/*`（12 个模块）<br>`packages/contracts/src/workspace/*`（8 个模块）<br>`packages/contracts/src/settings/*`（3 个模块） | 覆盖 `threadsContract`、`providersContract`、`projectsContract`、`filesystemContract`、`settingsContract` 及线程输入、流事件、Run/Attempt、策略、模型、Git Diff、Worktree、密钥引用等全部报文定义。 |
| **F1.3** | 服务端 HTTP / oRPC / SSE 接入与安全守卫 | `apps/server/src/transport/http/http-server.ts`<br>`apps/server/src/transport/http/routers.ts`<br>`apps/server/src/transport/http/write-guard.ts`<br>`apps/server/src/transport/http/{error-mapper,query}.ts`<br>`apps/server/src/transport/http/{attachments,workspace-files}.ts` | 监听回环地址 `127.0.0.1`；执行 Host/Origin 与写操作安全守卫；分发 oRPC OpenAPI 路由、`/healthz`、两条 SSE 实时流（单线程增量流与线程索引流）、附件上传/下载与工作区安全文件访问。 |
| **F1.4** | 桌面端 API 与查询客户端 | `apps/desktop/src/api/orpc-client.ts`<br>`apps/desktop/src/api/query-client.ts`<br>`apps/desktop/src/api/error-message.ts` | 封装类型安全的 oRPC 请求客户端、TanStack Query 全局配置与统一错误信封文案映射。 |

---

### D2 · 线程运行时与执行调度域

> 边界：单机 Host 的核心协调引擎，负责线程创建、消息入队与派发、策略裁决、Run/Attempt 推进、重启恢复与因果事件广播。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F2.1** | 运行宿主装配与线程生命周期编排 | `apps/server/src/main.ts`<br>`apps/server/src/runtime/runtime-host.ts`<br>`apps/server/src/runtime/launch-thread.ts`<br>`apps/server/src/runtime/send-message.ts`<br>`apps/server/src/runtime/scratch-directory.ts` | Effect Layer 根装配；编排 `launchThread`、`sendMessage`、`forkFromRun`、`setBinding`、`rename`、`archive`/`restore`、`settle`/`unsettle`、`resumeThread`、`queueAction`、`respondRequest` 与通用对话临时目录检查。 |
| **F2.2** | 策略裁决、输入队列派发与重试检查点 | `apps/server/src/runtime/policy-resolver.ts`<br>`apps/server/src/runtime/run-dispatch.ts`<br>`apps/server/src/runtime/run-executor.ts`<br>`apps/server/src/runtime/retry-store.ts`<br>`apps/server/src/runtime/turn-checkpoint.ts` | 对照请求权限、槽位只读限制与适配器能力裁决执行模式；管理单车道队列（`auto`/`steer`/`queue`）、预检失败暂停、派发至适配器执行及回合检查点。 |
| **F2.3** | Attempt 状态机、会话管理与取消控制 | `apps/server/src/runtime/attempt-state.ts`<br>`apps/server/src/runtime/attempt-control.ts`<br>`apps/server/src/runtime/attempt-events.ts`<br>`apps/server/src/runtime/session-manager.ts`<br>`apps/server/src/runtime/session-entry.ts` | 跟踪 Attempt 派发证据、原生终态、取消投递 ACK 与原生结束的区分；维护活跃 Provider 会话缓存与重启清场收口。 |
| **F2.4** | 因果事件总线、热流中心与读模型投影 | `apps/server/src/runtime/thread-event-bus.ts`<br>`apps/server/src/runtime/live-stream-hub.ts`<br>`apps/server/src/runtime/thread-read.ts`<br>`apps/server/src/runtime/thread-history-window.ts` | 基于 `thread_events.seq` 增量游标提供断线补帧与 `sync.resync_required`；内存广播热流（`LiveStreamHub`）；将快照与原生会话历史窗口投影为线程读视图。 |
| **F2.5** | 线程附件存储 | `apps/server/src/runtime/attachment-store.ts` | 管理两阶段上传的线程附件落盘、校验、元数据索引与读取。 |
| **F2.6** | 成员协作 | [编排接口](../../apps/server/src/runtime/orchestration-facade.ts)、[内核](../../apps/server/src/runtime/delegation-kernel.ts)、[决策](../../apps/server/src/runtime/child-decisions.ts) | 接收 MCP 工具调用，协调父子执行与答复权限。 |

---

### D3 · 运行态持久化存储域

> 边界：维护本机 SQLite 事实账本（`host-state.db`）的物理存储、Schema 约束、触发器校验与迁移验证；原生历史与高频增量不整份复制，但[表结构](../../apps/server/src/persistence/runtime/schema.ts)保存输入 prompt、成员 result_body 等业务正文。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F3.1** | SQLite 引擎、Schema 定义与迁移验证 | `apps/server/src/persistence/sqlite.ts`<br>`apps/server/src/persistence/host-state-db.ts`<br>`apps/server/src/persistence/runtime/schema.ts`<br>`apps/server/scripts/verify-sqlite-migration.mts` | 初始化 SQLite 连接、注册 `input_updated_payload` 触发器校验函数；按 [Schema](../../apps/server/src/persistence/runtime/schema.ts) 查项目、线程、运行、命令回执与委派数据。 |
| **F3.2** | 命令幂等与输入队列仓储 | `apps/server/src/persistence/runtime/runtime-store.ts`<br>`apps/server/src/persistence/runtime/queue-store.ts`<br>`apps/server/src/persistence/runtime/input-row.ts`<br>`apps/server/src/persistence/runtime/sqlite-runtime-stores.ts` | 管理 `command_receipts` 幂等回执与 `thread_inputs` 排队、插话、重排、取消和恢复操作。 |
| **F3.3** | Run / Attempt 执行与取消事实仓储 | `apps/server/src/persistence/runtime/execution-store.ts`<br>`apps/server/src/persistence/runtime/cancellation-store.ts`<br>`apps/server/src/persistence/runtime/attempt-row.ts` | 持久化 Run 状态转换、单线程活跃 Run 唯一性、Attempt 派发/丢失/终态证据及取消请求状态。 |
| **F3.4** | 因果事件账本与线程读模型仓储 | `apps/server/src/persistence/runtime/thread-events.ts`<br>`apps/server/src/persistence/runtime/thread-event-source.ts`<br>`apps/server/src/persistence/runtime/thread-read-store.ts` | 同事务追加 `thread_events` 因果事件；支持按 `settled`、分页游标与 `afterSeq` 查询线程列表、快照与增量变更。 |
| **F3.5** | 项目与 Worktree 槽位仓储 | `apps/server/src/persistence/runtime/workspace-store.ts` | 持久化项目记录（`projects`）及关联的工作树槽位（`worktree_slots`）。 |
| **F3.6** | 委派持久化 | [委派仓储](../../apps/server/src/persistence/runtime/delegation-store.ts) | delegations 保存任务与运行绑定，delegation_audit_events 记录审计事件。 |

---

### D4 · Provider 抽象与驱动托管域

> 边界：屏蔽底层 Agent CLI/协议差异，提供统一的驱动注册、模型能力探测、会话适配、事件归一化与子进程托管清理。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F4.1** | Provider 通用抽象核心（`@workloom/provider-core`） | `packages/provider-core/src/index.ts`<br>`packages/provider-core/src/driver/{provider-driver,provider-instance,snapshot}.ts`<br>`packages/provider-core/src/host/{provider-host,errors}.ts`<br>`packages/provider-core/src/session/{provider-adapter,session-runtime,session-types,events,runtime-instructions,tool-normalizer}.ts` | 定义驱动接口、实例能力快照、宿主错误分类、统一会话生命周期接口、事件模型、宿主指令注入与工具调用归一化器。 |
| **F4.2** | 服务端驱动与实例注册表 | `apps/server/src/providers/driver-registry.ts`<br>`apps/server/src/providers/provider-registry.ts`<br>`apps/server/src/providers/provider-host.ts` | 按驱动类型创建实例、管理启用状态、执行模型与选项合法性校验（`resolveModel`）及定时/按需刷新能力快照。 |
| **F4.3** | 执行器协议适配 | [Codex](../../apps/server/src/providers/codex/)、[Pi](../../apps/server/src/providers/pi/)、[Antigravity](../../apps/server/src/providers/antigravity/) | Host 默认注册 Codex App Server、Pi RPC 和 Antigravity ACP。由各驱动探测实例能力、适配原生会话与事件。 |
| **F4.4** | 受管子进程托管与孤儿清理 | `apps/server/src/process/provider-process-registry.ts`<br>`apps/server/src/process/agent-scope.ts` | 追踪受管 Provider 子进程 PID 与工作目录归属；Host 启动时检测未退出旧进程并阻断对应工作目录的自动续跑，防止并发写冲突。 |

---

### D5 · 工作区、Git 与文件系统域

> 边界：处理本地代码仓库的项目化接入、Git 分支/Worktree 隔离操作、Diff 计算及受控文件读取。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F5.1** | 项目与 Worktree 槽位管理 | `apps/server/src/runtime/workspace.ts` | 实现项目注册、新建、重命名、归档/恢复，工作树槽位注册、列出与移除，以及工作区文件模糊搜索。 |
| **F5.2** | Git 仓库概览与分支操作 | `apps/server/src/runtime/workspace-git.ts` | 读取 Git 仓库概览（是否为 Git 仓库、当前分支、HEAD、脏状态）、列出分支、切换分支（`checkoutBranch`）与同步本地登记（`syncBranches` 可补登记活动项目的工作树槽位，不执行 fetch）。 |
| **F5.3** | Git Diff 摘要与补丁计算 | [摘要](../../apps/server/src/runtime/git-diff-summary.ts) · [补丁](../../apps/server/src/runtime/workspace-git-diff.ts) | [路由](../../apps/server/src/transport/http/routers.ts)按线程绑定取根目录，分别计算文件列表与单文件补丁。改绑后对照[两个查询的失效顺序](../../apps/desktop/src/DOCUMENTATION.md#目录与检查器)。 |
| **F5.4** | 本地目录浏览与文件访问守卫 | `apps/server/src/runtime/filesystem.ts`<br>`apps/server/src/runtime/workspace-file-guard.ts` | 提供安全目录树浏览（用于添加项目），以及解析并拦截越界/符号链接逃逸的工作区文件访问守卫。 |

---

### D6 · 宿主设置与配置管理域

> 边界：集中管理本机 Host 的持久化配置项与驱动设置校验，作为前后端共享配置的唯一写入入口。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F6.1** | 服务端设置服务与校验存储 | `apps/server/src/settings/settings-service.ts`<br>`apps/server/src/settings/server-settings.ts`<br>`apps/server/src/settings/errors.ts` | 管理配置文件读写、按驱动校验更新（`validateSettings`）、重置工作台偏好、热重载、覆盖默认值以及变更流推送。 |

---

### D7 · 桌面端工作台与交互界面域

> 边界：[前端总览](../../apps/desktop/src/DOCUMENTATION.md)负责解释路由、本地编辑态、Query 缓存和订阅如何形成画面。查报文沿 D1，查交互与签字沿 D8 [界面地图](../../ui-design/README.md#界面地图)。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F7.1** | 应用引导、路由、全局状态、样式与国际化 | `apps/desktop/src/{main.tsx,router.tsx}`<br>`apps/desktop/src/stores/{ui-store,right-panel-store,theme-key}.ts`<br>`apps/desktop/src/styles/{tokens,globals,workbench}.css`<br>`apps/desktop/src/i18n/*`（11 个模块）<br>`apps/desktop/src/lib/{cn,diff-tree,workspace-links}.ts` | TanStack Router 路由（`/` 与 `/threads` 重定向）；Zustand UI/右侧栏/主题状态；深浅双主题 CSS Tokens；中英文资源与完整性校验；路径链接与 Diff 树工具函数。 |
| **F7.2** | 通用基础 UI 原语库 | `apps/desktop/src/components/ui/*`（`badge`, `banner`, `button`, `card`, `collapsible-panel`, `command-palette`, `dialog`, `form-field`, `kbd`, `motion`, `popover-surface`, `settings-primitives`, `tooltip`） | 封装基于设计 Token 的无业务基础交互组件与动效原语（含对应组件级 `*.stories.tsx`）。 |
| **F7.3** | 工作台主壳、侧边栏与项目管理交互 | `apps/desktop/src/components/workbench/{workbench-shell,workbench-top-bar,thread-sidebar}.tsx`<br>`apps/desktop/src/components/workbench/sidebar-*.{ts,tsx}`<br>`apps/desktop/src/components/workbench/{use-thread-tabs,use-overlay-focus,resize-handle,resize-state,thread-hover-card,inspector-links}.ts(x)`<br>`apps/desktop/src/components/workbench/{add-project-palette*,project-badge,project-dialogs,project-worktrees-section,rename-thread-dialog,host-overview,diagnostic-error,not-found-view}.ts(x)` | 组织左图标轨、可缩放项目/线程分组侧边栏、顶部上下文与操作区、全局快捷键、撤销提示、添加/管理项目弹窗、工作树清理、线程重命名与设置诊断入口。 |
| **F7.4** | 线程对话流、富文本 Composer 与实时同步 | `apps/desktop/src/features/thread/Threads.tsx`<br>`apps/desktop/src/features/thread/{conversation-stream,transcript-reader,progressive-outline-rail,thread-find,draft-hero-layout}.tsx`<br>`apps/desktop/src/features/thread/{tiptap-composer,composer*,use-attachment-input,attachment-*,queue-tray}.ts(x)`<br>`apps/desktop/src/features/thread/{draft-store,thread-store,thread-reducer,thread-index,stream-merge,viewport-scroll-store,api}.ts`<br>`apps/desktop/src/features/thread/{use-thread-stream,use-conversation-controller,use-thread-intent-prefetch,use-turn-retry,use-workspace-branches}.ts`<br>`apps/desktop/src/features/thread/{message-markdown,markdown-*,fence-*,code-block,mermaid-diagram,static-html-preview,rich-code-previews,safe-markdown-image,inline-file-chip,message-attachments}.ts(x)`<br>`apps/desktop/src/features/thread/{runtime-request-card,turn-changed-files-card,turn-diff-tree-card,turn-run-details,assistant-turn-footer,selection-divider,thread-failure*,card-frame,aggregate-changes,thread-settings}.ts(x)` | 覆盖草稿本地持久化与复用、幂等首发/续发与失败重试、SSE 增量与热流合并、Tiptap 富文本与 `@` 触发器输入、附件上传与预览、排队托盘、审批交互卡片、流式 Markdown/代码高亮/Mermaid/HTML 渲染、回合变更卡片与页内查找。 |
| **F7.5** | 右侧检查器与 Diff 审查 | `apps/desktop/src/features/inspector/{inspector-panel,thread-inspector-surface,inspector-tab-views,types}.ts(x)`<br>`apps/desktop/src/features/inspector/{diff-review,diff-tab-view,diff-mini-tree,diff-file-body,diff-status,file-link-chip}.ts(x)`<br>`apps/desktop/src/features/inspector/api/use-workspace-file.ts` | 提供右侧可折叠检查器面板，支持线程变更文件迷你树、Diff 补丁审查及工作区源码文件直接预览。 |
| **F7.6** | 设置、诊断、实例与用量 | [设置容器](../../apps/desktop/src/components/workbench/workbench-settings.tsx) · [登录](../../apps/desktop/src/features/providers/api/login.ts) · [检测](../../apps/desktop/src/features/providers/api/queries.ts) · [用量](../../apps/desktop/src/features/usage/usage-dialog.tsx) | 确认实例身份、刷新与失效；费用按[尝试与已知值](../product/README.md#登录与用量)解释。 |
| **F7.7** | 成员导航 | [会话组合](../../apps/desktop/src/components/workbench/managed-conversation.tsx)、[成员视图](../../apps/desktop/src/features/thread/delegation-member.tsx) | 选择成员、观察子会话和处理待办，见[交互场景](../../ui-design/README.md#成员协作)。 |

---

## 4. 设计评审与工程治理代码（D8–D9）

### D8 · 设计系统、同构 Story 与逻辑剧本域

> 边界：支撑 Workloom 的视觉规范真源、无测试套件的 desktop 4A 验收链路（ADR 0012）以及交互剧本验证。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F8.1** | 设计规范与 Token 同步 | `ui-design/DESIGN.md`<br>`scripts/design-tokens.mts` | 维护深浅双主题视觉规范，并校验/同步设计 Token 至前端 CSS 变量。 |
| **F8.2** | Storybook 评审环境与同构故事 | `apps/desktop/.storybook/*`<br>`apps/desktop/src/stories/workbench/*`（含复用产品组件的设计场景，见[界面地图](../../ui-design/README.md#界面地图)）<br>`apps/desktop/src/components/workbench/*.stories.tsx`、`apps/desktop/src/features/**/*.stories.tsx` | 提供真实组件与契约 Fixture 驱动的运行态同构故事（附件、插话与队列、流式阅读体验、Diff 检查器、工作台、项目生命周期、分支管理、设置页等）。 |
| **F8.3** | 前瞻设计态预览（Design-Only） | `apps/desktop/src/stories/design-only/*`（`canvas*`, `knowledge*`, `projects*`, `pull-requests*`, `thread-tools*`, `composer-extras*`, `modals*`, `review-frame`, `review-options`） | **仅用于人工视觉评审的设计态故事**，展示画布、知识库、项目看板、PR 审查与线程工具等未来里程碑界面，尚未接入真实 Host 路由。 |
| **F8.4** | Logic Studio 剧本与治理 | `ui-design/storyboards/{player.html,schema.json}`<br>`ui-design/storyboards/stories/S01–S09.story.json`<br>`scripts/storyboard-build.mts`<br>`scripts/storyboard-governance.mts` | 用结构化 JSON 剧本验证核心状态机链路（原子首发、崩溃恢复、策略审批、SSE 投影、热切换配置、线程结算、驱动能力交集、插话队列、两阶段附件上传）。 |
| **F8.5** | 离屏 Playwright UI 观测 | `scripts/ui-inspect.mts`<br>`scripts/ui-inspect-live.mts`<br>`scripts/ui-inspect-state.mts` | 驱动无头 Chromium 在双语言、多视口与深浅主题下抓取截图、DOM/AX 树与实页状态，服务 `pnpm ui:verify`。 |

---

### D9 · 工程治理、交付流与本地 PM 工具链域

> 边界：保障仓库工程质量、研发流程自动化、本地项目管理台账（ADR 0021）及 Agent 技能生态一致性。

| 编号 | 功能 | 包含模块 / 文件 | 职责说明 |
| --- | --- | --- | --- |
| **F9.1** | 开发联调与仓库质量门禁 | `scripts/dev.mts`<br>`scripts/gov.mts`<br>`scripts/check-fast.mts`<br>`scripts/check-repo-conventions.mts`<br>`scripts/conventions/{desktop-ui,docs-and-plans,packages-and-arch,shared}.mts`<br>`scripts/check-knip.mts`<br>`scripts/check-refactor-metrics.mts`<br>`scripts/test-policy.mts`<br>`scripts/lib/{ast,inputs,markdown,repo,report}.mts` | 负责一键本地启动前后端、快速校验与全量治理调度、架构/文档/UI 规范静态检查、未使用代码扫描（Knip）、重构复杂度/重复率/变异测试度量及测试编写边界策略检查。 |
| **F9.2** | 分支轨道判定与交付流 | `scripts/flow-context.mts`<br>`scripts/delivery.mts`<br>`scripts/lib/delivery-git.mts` | 识别当前仓库/分支交付轨道（`pnpm flow`），自动化执行 Track B 的 worktree 开工、推送、PR 创建与同步（`pnpm delivery`）。 |
| **F9.3** | 本地项目管理与 GitHub 单向镜像 | `scripts/pm/{scan,check,view,new,gh,gh-remote,project,files,markdown,git,jsonl,types}.mts` | 扫描并校验 `docs/milestones/` 与 `docs/work/`，生成 `ROADMAP.md` 与 `pnpm pm:status` 实时进度，提供新建工作项与 GitHub Issue 单向同步/只读补全。 |
| **F9.4** | Agent 技能同步与路由导引 | `scripts/sync-skills.mts`<br>`scripts/workloom-router.mts`<br>`scripts/workloom-guidance.mts`<br>`scripts/skill-invocation.mts` | 校验并同步项目技能索引，提供 Workloom 技能路由查询、工程导引输出与技能调用统计。 |

---

## 5. 按代码目录反查领域

| 代码根目录 | 唯一主归属领域 | 查阅范围 |
| --- | --- | --- |
| `packages/contracts/src/` | D1（F1.1–F1.2） | 按目录定位 |
| `packages/provider-core/src/` | D4（F4.1） | 按目录定位 |
| `apps/server/src/shared/` | D1（F1.1） | 按目录定位 |
| `apps/server/src/transport/` | D1（F1.3） | 按目录定位 |
| `apps/server/src/mcp/` | D2（F2.6） | 委派工具入口 |
| `apps/server/src/main.ts` | D2（F2.1） | 按目录定位 |
| `apps/server/src/runtime/`（执行核心） | D2（F2.1–F2.6） | 按目录定位 |
| `apps/server/src/runtime/`（`workspace*`、`filesystem`） | D5（F5.1–F5.4） | 按目录定位 |
| `apps/server/src/persistence/` + `apps/server/scripts/` | D3（F3.1–F3.6） | 按目录定位 |
| `apps/server/src/providers/` + `apps/server/src/process/` | D4（F4.2–F4.4） | 按目录定位 |
| `apps/server/src/settings/` | D6（F6.1） | 按目录定位 |
| `apps/desktop/electron/` | D7 | 原生窗口、菜单、任务通知与 Host 托管 |
| `apps/desktop/src/api/` | D1（F1.4） | 按目录定位 |
| `apps/desktop/src/{main.tsx,router.tsx,stores,styles,i18n,lib,components,features}/` | D7（F7.1–F7.7） | 按目录定位 |
| `apps/desktop/.storybook/` + `apps/desktop/src/stories/` + `ui-design/` | D8（F8.1–F8.4） | 按目录定位 |
| `scripts/` | D8（F8.1, F8.4, F8.5）+ D9（F9.1–F9.4） | 按目录定位（脚本按功能互斥划分） |
