# 01 技术栈与构建边界

本文约束 Workloom 自身的技术选型与依赖边界，不约束被接入项目的语言、框架或目录。全文严格区分**技术选型理由**、**当前已落地实现**与**未来演进路径**。
[返回总览](README.md) · [现行代码领域地图](codebase-domain-map.md)。

## 选型矩阵：技术理由、现行实现与未来路径

| 部位 | 选型理由 | 当前已落地实现（As-Is） | 未来演进路径（Target / Later） |
| --- | --- | --- | --- |
| **前端应用与路由** | 本地桌面/Web SPA 无需 SSR，强调类型安全与轻量启动 | `apps/desktop`：React 19 + TypeScript + Vite + TanStack Router（`/` 挂载工作台，`/threads` 带参重定向回 `/`）；可选 Electron 原生壳（`apps/desktop/electron/`）提供打包、托盘/菜单与 Host 托管 | 保持同一前端单页；按插件装配开放知识库、项目管理与设计画布视图 |
| **UI 组件与主题** | 统一无障碍原语与双主题 Token 单一真源，杜绝多套组件库混杂 | Tailwind CSS v4 + `@base-ui/react`（全仓零原生 `<select>`）+ `motion/react` + CVA + `lucide-react`；Loom Atelier 双主题（`Loom Obsidian` / `Loom Vellum`）由 [DESIGN.md](../../ui-design/DESIGN.md#9-设计-token-契约) 编译至 `tokens.css` | 持续沿用同一设计契约；独立画布复用同源 Web 栈 |
| **前端状态与持久化** | 运行终态归 Host，前端只缓存读视图与本地编辑态，防刷新重发 | 线程视图缓存于独立 `QueryClient` `threadViews`（[thread-store.ts](../../apps/desktop/src/features/thread/thread-store.ts)，保留最近未观察项最多 12 条）；`localStorage` 仅存草稿与未确认续发请求（[draft-store.ts](../../apps/desktop/src/features/thread/draft-store.ts)）、主题/语言/访问时间/分组折叠（[ui-store.ts](../../apps/desktop/src/stores/ui-store.ts)、[i18n/start.ts](../../apps/desktop/src/i18n/start.ts)）与右栏标签（[right-panel-store.ts](../../apps/desktop/src/stores/right-panel-store.ts)） | 多人协作阶段按需评估 IndexedDB 作为本地草稿恢复缓冲，不作为共享真相 |
| **对话与内容呈现** | 结构化上下文输入与纯文本源码审查分离，避免 Markdown 富文本往返损坏 | Composer 采用 Tiptap/ProseMirror（支持 `@文件`、`@Agent`、`/命令`、`$技能`、线程引用胶囊与附件）；消息展示用 `react-markdown` + 代码高亮/Mermaid/静态 HTML 预览；检查器支持文件预览、源码只读查看与逐轮/工作区 Diff | Later Knowledge 补齐轻量源码/Diff 微调编辑器（CodeMirror 6 或 Monaco 二选一，不接 LSP/IDE）与 `[[` 双链补全；画布补 `@Node` 选区胶囊 |
| **后端与组合根** | 前后端共享 TypeScript 契约，资源生命周期与并发需要显式作用域管理 | `apps/server` 运行于 Node.js 24 + TypeScript；组合根 [host-program.ts](../../apps/server/src/host-program.ts) 用 Effect Layer 装配子进程锁、设置、三驱动注册、`HostStateDb`、`RuntimeHost` 与 HTTP/SSE/MCP 服务 | 保持单 Host 进程；多宿主复用驱动时再按真实消费者拆分 `packages/providers/` |
| **跨端协议与流** | 命令请求强校验、读流轻量化，且线协议可直接在浏览器运行 | `packages/contracts` 使用浏览器安全的 `zod` + `@orpc/contract`（[ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)）；命令/快照走 oRPC HTTP，增量同步走两条单向 SSE（`/api/threads/stream` 与 `/api/threads/:threadId/stream`）；协作用 Host 本地 MCP Server | 后续按需为交互终端（`node-pty` + `xterm.js`）与局域网协作增加专用 WebSocket 通道 |
| **本地数据库** | 单机零外置数据库依赖，强事务保证命令幂等与因果事件有序 | Node 24 内置 `node:sqlite`（`DatabaseSync`）+ `drizzle-orm/node-sqlite` 管理 `host-state.db`；[sqlite.ts](../../apps/server/src/persistence/sqlite.ts) 启用 WAL、`foreign_keys = ON`、`BEGIN IMMEDIATE` 写事务与 `input_updated_payload` 触发器校验；迁移 SQL 归 `apps/server/drizzle/` | Later Knowledge 增加物理隔离的派生索引库 `knowledge-index.db`（FTS5 + 轻量 JS 中文分词，见 [ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）；多 Host 写并发真实出现前不迁 PostgreSQL |
| **成果、代码与工具** | 脱离 Workloom 仍可直接读写与审阅，不锁死专有格式 | 代码隔离基于本机 Git + Worktree；附件两阶段落盘于 Host 状态目录；执行器原生会话留存各自存储 | Later 按需接入 `node-pty` + `xterm.js` 交互终端、Playwright/Chromium 受控浏览器、CodeGraph 产品检索与独立 `tools/design-studio/` |
| **测试与验证** | 核心协议与并发状态机需确定性回归，桌面界面重视觉、交互与真机流 | `apps/server`、`packages/contracts`、`packages/provider-core`、`scripts/` 使用 Vitest 与回放夹具；`apps/desktop` 永久 4A 无断言套件（[ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)），采用静态护栏 + 同构 Story + `pnpm ui:inspect` + 实页验收 | 延续同一分工；新增跨包或并发内核语义时显式申请核心包写测授权 |

> 具体包版本以根 `pnpm-workspace.yaml` 与各包 `package.json` 为准；未来路径中的候选包（如 `@xyflow/react`、`xterm.js`、CodeMirror 6/Monaco、Yjs 13）均未进入现行运行依赖，在对应实施 Issue 中锁定版本与许可。

## 前端技术栈

Workloom 客户端由单一 React + TypeScript + Vite + TanStack Router 应用构成；桌面安装版（M1.6.1 已交付 deb）由 `apps/desktop/electron/` 外包本地窗口、菜单与 Host 托管，不改变渲染层架构。

- **视图与状态边界**：Host 持有线程、队列、Run/Attempt 与委派事实；客户端通过 oRPC HTTP 拉取快照，经 `/api/threads/stream` 与 `/api/threads/:threadId/stream` 两条单向 SSE 同步增量与热流（[ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md)）。
  - `threadViews`（[thread-store.ts](../../apps/desktop/src/features/thread/thread-store.ts)）作为独立 `QueryClient` 存放按 `threadId` 索引的快照、实时热流与系统提示，切换线程时保留最近 12 条未观察视图以实现热切换；它不持久化到磁盘，刷新后从 Host 重建。
  - `localStorage` 仅用于客户端草稿及未确认续发请求（`useDraftStore`）、主题键 `workloom-theme`（`'dark' | 'light'`）、语言偏好、侧栏访问时间戳/分组折叠与按线程的右侧检查器标签（`workloom:right-panel:v1`）。它不存储 Provider 密钥，也不能覆盖 Host 的运行终态。
- **与 T3 Code 参考实现的区别**：前端工程结构与 Tiptap Composer / `react-markdown` 分工参考 T3 Code 固定提交 `90a098bb4b`，但 Workloom 不引入 Effect Atom React、不照搬上游 Web 断言套件（见 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)），并采用自有 Loom Atelier 设计体系（[DESIGN.md](../../ui-design/DESIGN.md)）与离线打包字体（`Inter Variable`、`JetBrains Mono Variable`）。
- **验证边界**：打开已有对话、切换成员或检查器再刷新，必须恢复同一 Thread 状态并从原生历史读回消息，不得触发第二次发送；具体客户端恢复链路见 [apps/desktop/src/features/thread/DOCUMENTATION.md](../../apps/desktop/src/features/thread/DOCUMENTATION.md)。

## 首版统一使用 TypeScript

Host 与共享包统一运行于 Node.js 24 与 TypeScript。按 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)，`packages/contracts` 仅对真实跨进程线协议使用无副作用的 `zod` 与 `@orpc/contract`；未跨进程传输的内部模型保持纯 TypeScript。服务端实现、Drizzle 行类型与 UI 元数据不得泄漏进共享契约。

### Effect 仅用于 Host 基础设施

Effect 限定在服务端基础设施与资源编排层：
- [host-program.ts](../../apps/server/src/host-program.ts) 通过 Effect `Layer` 与 `acquireRelease` 统一管理 Host 独占锁、受管 Provider 子进程 spawner、设置服务、驱动注册表、SQLite 连接、运行时宿主与 HTTP/SSE 服务的启动顺序与成对释放；
- `packages/provider-core` 的宿主端口允许暴露 `Effect` 与 `Stream` 以表达进程、会话与事件流生命周期；
- `apps/desktop` 与 `packages/contracts` 严禁依赖 Effect；纯协议转换与无资源副作用逻辑可直接使用普通 TypeScript。

**边界（Non-Goals）**：
- T3 Code 是架构参考而非运行时依赖；不因参考或开发工具切换而改变 Workloom 自有 Host 边界。
- 不为尚未证实的吞吐瓶颈重写 Rust 后端；局部性能问题优先在现有栈内定向替换组件。

## 前后端分离不等于安装复杂

- **当前实现**：开发期由 `pnpm dev` 分别启动 Host 与 Vite；桌面发布版（Linux deb 等）由 Electron 主进程拉起单一本机 Host 并托管静态前端（关窗隐藏，退出应用才停止 Host，见 [m1.6.1-desktop-runtime-continuity.md](../work/m1.6.1-desktop-runtime-continuity.md)）。
- **安全与恢复边界（遵循 [INV-01](README.md#全局架构公理architectural-invariants)）**：
  - 浏览器与渲染进程不持有 Provider 密钥，不直接访问工作目录或执行 Shell；
  - 关闭窗口、切换页面或刷新浏览器不向 Provider 发送停止指令；重开仅按游标补读状态。

### 本机客户端接入

**当前实现**：[打包入口](../../apps/server/src/main.ts)由 Electron 经私有 IPC 传入会话，Host 在随机回环端口监听。开发版 [CLI](../../apps/server/scripts/run-details.mts) 访问已运行的回环 Host。知道端口不等于持有桌面会话。

**目标架构（权限边界已确认，尚未开放）**：Host 的启动、恢复和退出仍归原宿主。客户端只发现并连接既有实例，核对实例、协议版本和访问范围；发现失败不能代启动或转连其他实例。首个能力只开放[运行详情](11-observability.md#查询与运行详情)，不转发完整业务 API。连接中断不停止业务，重连重新授权。

首期仅 Linux deb。Desktop 保留私有会话；CLI 通过本机授权取得独立的运行详情只读会话，最长两分钟，命令结束即撤销。MCP 仅使用已绑定的 Agent 会话。Host 每页重验身份与对象权限，三种凭据不可互换。

本批采用应用层授权，不加外层沙箱，不要求每次连接弹窗。端点可达不代表获权；能使用同一本机授权材料的进程可能以 CLI 身份操作，短期会话不能证明是人发起。验证与回退见[重构计划](../plans/2026-12-17-conversation-observability/07-host-access-and-mcp.md)。

## 目标代码边界

当前实际目录结构以 [现行代码领域地图 · 按目录反查](codebase-domain-map.md#4-按目录反查领域职责) 为准（`apps/desktop`、`apps/server`、`packages/contracts`、`packages/provider-core`）。以下仅说明未来随真实需求演进时的目标拆分边界，**不是当前已存在目录**：

```text
apps/
  desktop/         现行 Web 前端与 Electron 壳（未来继续承载可选工作台视图）
  server/          现行本机 Host（API、协调、持久化、当前三驱动与本地 MCP）
packages/
  contracts/       现行跨端 Zod/oRPC 契约
  provider-core/   现行驱动抽象、能力快照与事件归一化
  providers/       （未来按多宿主复用需求从 apps/server/src/providers 抽离）
  rd-core/         （Later Workbench）可选研发流程阶段与完成条件
  workbenches/     （Later Workbench）工作台清单与插件装配契约
  integrations/    （Later Knowledge/Workbench）代码图谱、文档索引与外部来源适配器
tools/
  design-studio/   （Later Canvas-Collab）独立纯设计画布，经 StudioHostAdapter 回嵌
```

运行核心不得反向依赖 `rd-core` 或 `design-studio`（遵循 [INV-02](README.md#全局架构公理architectural-invariants)）。

### Host 数据库与领域仓储

按 [ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)，业务模块只依赖窄存储端口（`apps/server/src/shared/ports/`），SQLite 适配器留在 `apps/server/src/persistence/`，统一在 [host-program.ts](../../apps/server/src/host-program.ts) 通过 Effect `Layer` 装配：

1. **现行主库 `host-state.db`**：
   - 使用 Node 24 内置 `node:sqlite` + `drizzle-orm/node-sqlite`，启动时自动运行 `apps/server/drizzle/` 中经审查的 SQL 迁移并执行 `PRAGMA foreign_key_check`。
   - 写入统一走 `withWriteTx`（`BEGIN IMMEDIATE`）避免读写升级锁冲突，提交后才通过 `onWriteCommit` 广播事件或触发外部 Provider 调用。
   - 自 v3 起在连接上注册确定性 SQL 函数 `input_updated_payload`，`thread_inputs` 更新触发器经共享 `threadChangeSchema` 校验后记录事件；任意写入 `thread_inputs` 必须通过已注册该函数的 Host 连接，外部 SQLite 客户端只宜只读检查。
   - `thread_events` 承载快照投影所需的 `timelineByRun`、`systemMarkers`（含分支来源标记）及单线程 SSE 游标，不可仅按 SSE 补读窗口裁剪整表。
2. **未来派生索引库 `knowledge-index.db`（Later Knowledge）**：
   - 与 `host-state.db` 物理分离，走平级独立迁移链；从本机项目经验和当前 checkout 正式资料分别构建，只存可重建的全文与别名索引。反链按需从可见正文派生，首版不构建全量关系图。
   - 索引损坏或启动失败仅降级检索并后台单次自愈，不阻断 Host 对话与工作区直读，也不触碰主库事务与写锁。

### 项目检查协议与实现归属

- **现行仓内静态边界门禁**：[check-repo-conventions.mts](../../scripts/check-repo-conventions.mts) 已强制以下依赖方向：
  - **C7**：限制各包依赖集合（如 `packages/contracts` 仅允许 `zod` 与 `@orpc/contract`）。
  - **C11**：桌面端禁止 `api` 导入 `features`/`components`/`stores`，禁止 `stores` 导入 `features`，禁止 `feature` 跨导入其他 `feature` 或 `workbench`，禁止 `components/ui` 导入业务层。
  - **C22 / C25**：跨包导入必须走包根入口；服务端禁止 `providers → runtime`、`persistence → runtime`、`runtime → persistence` 与 `transport → persistence`，层间一律经端口在组合根装配。
- **未来产品侧项目检查接入（Later Workbench）**：接入外部项目时复用项目自身编译器、Lint、测试与 CI，通过共享 Schema 关联[项目绑定](03-workbench-and-tools.md#项目绑定配置)、[本次采用记录](02-runtime-and-providers.md#本次任务采用记录)与 `CandidateRef` / `EvidenceRef`，不强迫被接入项目迁移工具链。

## 协作编辑选型与边界

- **设计画布（Later Canvas-Collab）**：按 [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 独立为 `tools/design-studio/`，只渲染 HTML/CSS 沙盒与静态 PNG 对比板，不引入矢量节点树（`.fig`/`.pen`、Skia/CanvasKit）、`tldraw`、`agentation` 或生产源码 AST 直写；详细选型见 [10 UI 设计画布](10-ui-design-canvas.md#技术栈选型)。
- **文档编辑与多人协作（Later Knowledge / Later Canvas-Collab）**：正式知识以 Markdown 文件 + Git 为真源，本机项目经验独立保存为 Markdown，人类通过预览、源码与 Diff 审查微调，Tiptap 仅用于 Composer，不建设 Markdown 富文本双向往返。单人首版不引入 Yjs；后续多人实时协作阶段再验证 **Yjs 13 + y-prosemirror 1.x** 兼容组合（不混用本地参考中的 Yjs 14 RC，见 [08 参考采纳索引](08-references.md#协作编辑本地包版本快照2026-11-17)）。

## 中文全文索引不新增原生编译依赖

*（Later Knowledge 目标选型，尚未实现）*

未来接入 `knowledge-index.db` 时，首选 Node.js `Intl.Segmenter` 中文分词与 FTS5，另保留路径、工具名等标识符的精确匹配，写入与查询采用一致的 NFKC 和大小写归一化，仅作用于派生索引而不改写 Markdown。FTS5 内置 `trigram` 不匹配少于 3 个 Unicode 字符的短词（如两字中文词），不能单独承担中文搜索。接入前须核验 `node:sqlite` 内置 SQLite 的 FTS5 支持并在真实中文/中英混合语料上实测，不引入需本机 C/C++ 编译的原生分词扩展或独立搜索服务。

[项目记忆](07-knowledge-memory.md)以 Host 本地 MCP 提供搜索、分段读取、条件保存。复用 Effect Layer 装配文件、索引与运行端口；手动和空闲 Dream 共用普通 Agent 执行路径。Host 提供批次内来源，按[来源版本](../decisions/0034-memory-scope-and-dream-recovery.md)记录处理结果；重启按需重排，不引入独立调度服务。
