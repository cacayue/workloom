# 01 技术栈与构建边界

目标架构。当前桌面、Host 与共享包的实现边界见下文。架构基线：[Issue #4](https://github.com/cacayue/workloom/issues/4)；本轮优化：[Issue #23](https://github.com/cacayue/workloom/issues/23)。
[返回总览](README.md)。

下表约束 Workloom 自身，不约束接入的 ToB 项目。新/老项目通过[静态画像与 Bootstrap](03-workbench-and-tools.md#项目分析与一键启动bootstrap)选择适用能力；不因 Host 使用 TypeScript 就要求项目迁移语言、框架或目录。

| 部位 | 首选技术 | 采用理由与边界 |
|---|---|---|
| 主前端 | React + TypeScript + Vite + TanStack Router | 接近 T3；不需要 Next.js 服务端渲染 |
| UI 组件 | Tailwind CSS v4 + `@base-ui/react` + `motion/react` + CVA + Loom Atelier 设计契约 | 全量交互原语统一走 Base UI（含 `Select`、`SegmentedControl`，全仓零原生 `<select>`）；双主题（`Loom Obsidian / Loom Vellum`）与令牌以 [DESIGN.md](../../ui-design/DESIGN.md#9-设计-token-契约) 为唯一真值，不混用多套顶层组件库 |
| 对话 | 共享 ThreadStore、流式消息、结构化工具卡片 | 普通布局和画布布局使用同一对话实现 |
| Composer | 轻量 Tiptap/ProseMirror 或受控富文本输入 | 按范围补全 `$技能`、`/命令`、`@文件`、`[[文档双链`、`@Node` 选区胶囊等结构化补全 |
| 文档 | Markdown 文件 + react-markdown 预览 + 轻量源码/Diff 编辑器（CodeMirror 6 或 Monaco） | Agent 写源码；人类预览、审查与微调；首版不做 Markdown 富文本往返 |
| 设计画布 | 独立模块 `design-studio`：HTML + CSS 沙盒画板与 PNG 对比画板，`@xyflow/react` 画板容器 + 本地 HTTP/SSE + CLI Agent Runner | 只做设计并导出 `design-handoff` 交接包，不读写业务源码；见 [10 UI 设计画布](10-ui-design-canvas.md#技术栈选型)（目标架构，尚未实现） |
| 后端 | Node.js 24 系列 + TypeScript；基础设施使用 Effect | 宿主侧用 Effect 管理资源并编排执行 |
| 应用协议 | oRPC HTTP + Zod；原生通道独立 | 现行命令与快照走 HTTP，增量走 SSE；终端 WebSocket 是后续专用通道。见 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) |
| 本地数据 | SQLite WAL + Drizzle ORM + `thread_inputs` 持久化输入队列 | 一个 Host 拥有数据库；副作用在事务提交后执行 |
| 成果存储 | Markdown + Git；设计与证据使用受控文件 | 文档不另建 Revision；设计快照和证据按资源类型保留 |
| 文档索引 | SQLite FTS5 + 轻量 JS 中文分词 + Markdown 链接解析 | 不新增原生编译依赖；正反向导航可重建，短词效果须验证 |
| 代码 | Git + worktree + 版本化差异 | 每个并行写任务使用独立 worktree |
| 终端 | node-pty + xterm.js | 后端拥有 PTY；前端仅显示与发送输入 |
| 浏览器 | Chromium + Playwright/CDP | 先贯通可见浏览器、接管与截图证据 |
| 后续多人协作 | Yjs 13 兼容组合 + y-websocket | 单人首版不接入；后续中央认证房间，IndexedDB 仅作本地恢复 |
| 测试与验证 | 核心包（`server` / `contracts` / `provider-core` / `scripts`）使用 Vitest + Provider 回放夹具；`apps/desktop` 不设自动化断言套件，改用静态护栏 + 同构 Story + `ui:inspect` + 实页验收 | 按[测试编写边界](../handbook/standards/engineering-and-writing.md#测试编写边界)选择接缝，具体验收入口见[功能索引](../../.agents/skills/verify/features/) |
| 构建与交付 | pnpm workspace；本地 Web 优先 | 服务与前端分别构建；后续 Electron 只做安装和系统桥接 |

辅助面板标签（右侧 Surface 与知识库）、前进/后退历史及面板展开状态属于客户端导航偏好，刷新恢复后按资源 ID 重新订阅，不重发命令（对话本身不设顶栏多标签）。底部抽屉与 Surface 终端共享 Host 的 PTY 标识、cwd 和输入租约；显式新建终端才分配另一会话。

设计画布是独立工具模块，不并入 `apps/desktop` 或 Host（[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)）。它复用 React 19、Vite 8、Tailwind v4、`@base-ui/react`、Zustand、Zod、`lucide-react` 与根目录已有的 `playwright-core`，只新增 `@xyflow/react` v12、本地 HTTP/SSE 服务（`hono` 或 `@orpc/server` 二选一）、`chokidar` 与可插拔 CLI Agent Runner，新增依赖须为 MIT 或 Apache-2.0。画布不引入 `.fig` / `.pen` 节点树、Skia / CanvasKit、`tldraw`、`agentation`，也不引入生产源码 AST 直写、`code-inspector-plugin`、`bippy`、SourceMap 解析或任何框架运行时探针。原「JSX/TSX、Vue SFC 属性写回」目标已由 ADR 0022 取消；各目标栈的代码落地由开发侧 Agent 按交接包完成。

SDK 指软件开发工具包。Host 指持有执行资源的后端服务。

**具体包版本在实施 Issue 中锁定。** 上表是技术方向，不是已经验证的兼容锁文件。
DSH 提供插件设计参考，首版不再加入第二套 Cordis 容器。
T3 当前终端使用 libghostty-vt。选择 xterm.js 是减少原生构建链的取舍，不是对 T3 源码的描述。

## 前端技术栈

Workloom 的 Web 客户端以 **React + TypeScript + Vite + TanStack Router** 为主线。普通布局与画布布局是同一应用的两种视图。下表区分目标选型和仅供实施时比较的 T3 做法。

| 层次 | Workloom 的选择与职责 | T3 Code 的对应做法 |
|---|---|---|
| 应用与路由 | React 渲染工作台，TypeScript 描述组件与共享契约，TanStack Router 定位工作区与对话。进入路由只读取已有状态，不启动回合。 | React 19.3、TypeScript、TanStack Router；工作台不是 Next.js 应用。 |
| 开发与构建 | pnpm workspace 内由 Vite 构建 Web 产物，与 Host 独立构建。首版不依赖服务端渲染。 | 使用 Vite Plus 1.4 的 `vp dev`、`vp build`；Workloom 不据此锁定工具版本。 |
| 样式与基础控件 | Tailwind CSS v4 负责布局与语义样式，Base UI 提供全量交互原语（键盘、焦点、下拉 `Select` 与弹层，全仓零原生 `<select>`），`motion/react` 承载零过冲微交互（含 `SegmentedControl` 与 `MotionMenuHighlight`），CVA 与 `tailwind-merge` 管理变体与类名，离线打包 `Inter Variable` 与 `JetBrains Mono Variable`（零外链 CDN）。双主题（`Loom Obsidian` / `Loom Vellum`，兼容 `localStorage['workloom-theme']` 键值 `'dark' \| 'light'`）与五级光学深度令牌由 [DESIGN.md](../../ui-design/DESIGN.md#2-色彩系统color-tokens) 单源编译至 `tokens.css`，组件与交互契约见 [DESIGN.md §6](../../ui-design/DESIGN.md#6-核心组件规范core-components)。 | Tailwind CSS 4、Base UI、CSS 变量；shadcn 配置管理本地组件，Lucide 提供图标，CVA 与 tailwind-merge 处理样式变体和类名。 |
| 状态与通信 | 两种布局共用 ThreadStore。Host 拥有运行状态；客户端通过 HTTP 读取快照，并通过两条单向 SSE 流同步更新：`/api/threads/stream` 推送线程列表，`/api/threads/:threadId/stream` 按游标补读单线程事件（见 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md)）。焦点、选区和面板展开留在界面侧。 | 源码同时使用 Zustand 与 Effect Atom React。它们是状态实现参考，不是 Workloom 必须同时引入的两个状态库。 |
| 内容展示与编辑 | Composer 使用轻量 Tiptap/ProseMirror 或受控输入承载结构化补全；消息与文档用 react-markdown 展示。代码/Markdown 源码与 Diff 优先验证 CodeMirror 6，Monaco 为替代候选，二选一，不同时引入；仅用于高亮、审查与微调，不接 LSP、IntelliSense 或插件市场。 | Tiptap/ProseMirror 用于 Composer；react-markdown、remark-gfm、remark-math 与 KaTeX 支持展示。渲染插件按 Workloom 内容需求选取。 |
| 专用工具视图 | 设计画布由独立 `design-studio` 提供并经适配器回嵌，画板跑在隔离来源的 sandbox iframe 中，不叠加生产 DOM Inspector；开发侧页面预览使用受控 Chromium。终端以 xterm.js 显示 Host 的 PTY。工具权限由 Host 判断。 | 终端参考使用 libghostty-vt；Workloom 不因参考实现更换终端内核。 |
| 协作与恢复 | 单人首版不接 Yjs；多人阶段再验证下文的兼容组合。IndexedDB 只做本地恢复；页面重开不重发命令，也不把本地副本当作共享正文。 | 协作与持久化遵循 Workloom 自身契约，不从 T3 组件清单推导。 |
| 测试与交付 | `apps/desktop` 不设自动化断言套件（见 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)），以静态护栏（Tokens / C11–C19 / `storybook:build`）、同构 Story、`ui:inspect` 离屏观测与真实路由/Host 验收验证交互与恢复；共享协议纯逻辑归位 `packages/contracts` Vitest。本地 Web 优先，Electron 后置。 | 不照搬上游 Web 包单元与 Playwright spec 测试栈；改以同构 Story + `ui:inspect` + 实页验收闭环。 |

**参考依据。** T3 数据来自固定提交 `90a098bb4b` 的[工作区版本目录](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/pnpm-workspace.yaml)、[Web 包清单](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/package.json)与[组件配置](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/components.json)。Aceternity 是可选的局部动效参考，不替换 Base UI，也不要求引入 Next.js；选用规则见[前端开发指引](../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md)。

**如何验证这些边界。** 打开已有对话，切换布局，再刷新：应恢复同一 Thread 与运行状态，并从 Provider 原生历史读取消息；不可读时标明缺口。Provider 不应收到第二次启动。编辑文档后从源码视图读回 Markdown，确认未改动语法仍保留；切换预览不重写源文件。Composer 胶囊发送后仍应定位原来源，不向文档写入编辑器内部结构。完整交互与工具职责见[工作台与工具](03-workbench-and-tools.md)。

## 首版统一使用 TypeScript

首版自有 Host 采用 Node.js 24 系列与 TypeScript。按 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)，`packages/contracts` 对真实跨进程线协议使用浏览器安全、无副作用的 `zod` 与 `@orpc/contract` 作为单一事实源；未传输的内部契约保留纯 TS。服务端实现和 UI 元数据不进入共享契约，桌面端不依赖 Effect。实施时优先验证单 Host 上的 Agent 执行、取消、断线重连和 Linux 部署。

### Effect 仅用于 Host 基础设施

宿主使用 Effect 管理 Provider 子进程与会话的获取、取消和释放，也用 Queue、Fiber、Semaphore 与 Layer 编排输入消费、并发派发及启动恢复。`packages/provider-core` 的宿主端口可以暴露 Effect 和 Stream；Desktop 与跨进程线协议不依赖 Effect。普通协议转换和不管理资源的逻辑仍可使用直接的 TypeScript。

**约束与边界（Non-Goals）**：
- T3 是运行架构参考而非运行时依赖；当前围绕 Issue 使用 T3 开发，不改变 Workloom 自有 Host 的目标边界。
- 首版不引入 Rust 后端；仅当部署明确要求脱离 Node.js，或实测证实原生接口、资源占用与吞吐在现有栈内无法局部解决时才重议。
- 遇到单组件性能或兼容问题时优先评估局部替换，不重写整个 Host。

## 前后端分离不等于安装复杂

个人版由启动器运行单个 Host 并提供构建后的前端。开发期前端独立热更新，部署时既可独立托管也可由 Host 直接提供静态资源。页面按 Thread 读取状态快照并按游标订阅后续增量事件（遵循 [INV-01](README.md#全局架构公理architectural-invariants)）。

**约束与边界（Non-Goals）**：
- 浏览器不持有 Provider 密钥，不直接访问工作目录或执行 Shell。
- 关闭或刷新页面不向 Provider 发送停止请求。

## 目标代码边界

以下路径是实现时的目录边界建议，并非已存在的产品源码：

```text
apps/
  web/ | React 双布局、对话与工具面板
  host/ | API、鉴权、协调、持久化与运行资源
packages/
  contracts/ | 版本化命令、事件与能力描述
  rd-core/ | 可选研发工作台的阶段与交付方法
  providers/ | Codex、Pi、ACP 适配器
  workbenches/ | 工作台清单与默认能力组合
  integrations/ | 浏览器、项目管理、文档索引与记忆
tools/
  design-studio/ | 独立 UI 设计画布（protocol / client / server），经 StudioHostAdapter 回嵌
```

运行核心独立负责 Thread 与 Run 调度，不依赖 `rd-core`（遵循 [INV-02](README.md#全局架构公理architectural-invariants)）。文档索引服务横向服务普通模式与工作台并复用成熟解析器；SQLite 派生索引与独有评论、私人记忆采用独立的清理与备份边界（遵循 [INV-03](README.md#全局架构公理architectural-invariants)）。

### Host 数据库与领域仓储

目标架构：业务模块定义调用者需要的存储能力，SQLite 实现契约，Host 启动入口经 Effect `Layer` 统一装配（`HostStateDb`、领域 `*Stores` 与 `RuntimeHost`）；物理双库边界、故障降级与无跨模块 UOW 约束见 [ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)。以发送为例，Transport 只引用 Runtime 用例；Runtime 定义命令受理、派发队列、执行写入和快照查询接口，不导入数据库连接、行类型或 ORM。一个 SQLite 适配器可实现多个窄接口，不为每张表建通用仓储。跨端只共享命令、回执、快照和事件，不导出仓储。

#### 目标目录：领域定义接口，Drizzle 负责落库

以下路径相对于当前服务端目录 `apps/server/`。SQLite 是物理数据库，Drizzle ORM 负责表定义和查询，Drizzle Kit 在开发时生成 SQL；生成迁移与 Host 启动时执行迁移是两件事。

```text
src/runtime/                     发送、执行、快照用例及各自需要的存取接口
src/persistence/runtime/
  schema.ts                      Runtime 的表、索引、外键和唯一约束
  runtime-store.ts               用 Drizzle 实现 Runtime 接口及其事务
src/persistence/sqlite.ts        打开连接、设置 WAL/外键/锁等待、执行迁移、关闭连接
src/main.ts                      装配存储实现；初始化成功后才开放服务
drizzle.config.ts                指定参与生成的领域 schema 和 SQL 输出目录
drizzle/                         经审查的迁移 SQL 与生成元数据；迁移随 Host 交付
```

#### Agent 如何接入一个领域

1. **先定事实源和用例。** 说明谁写、谁读、哪些事实必须保留、哪些数据可以重建。接口放在使用它的业务模块；跨领域调用服务，不导入别人的表。共享契约不导出 Drizzle 行类型。
2. **按业务动作定事务。** `SendCommandStore.accept` 在 `BEGIN IMMEDIATE` 短事务内复核幂等键和绑定，一起提交 `thread_inputs` 输入、回执及相应状态变更。每个 Thread 至多有一个 `queued` 或 `running` Run；该约束不限制等待输入的数量。已有活跃 Run 时，普通排队只返回 `inputId`（`runId: null`），符合条件的插话则指向当前 Run。提交后才调用 Provider；插话送达未知时暂停队列等待核对。指纹字段、重放和提拔规则见[发送、原生回合与中断恢复](02-runtime-and-providers.md#发送原生回合与中断恢复)。
3. **按领域维护表，按物理库初始化。** 在对应的 `src/persistence/<领域>/` 修改表定义和适配器，生成并审查 SQL；检查约束、索引以及 SQL 是否随打包产物可读。每个物理库只有一条有序迁移链，由 Host 执行；仓储不自行建表或升级。主状态库 `host-state.db` 走 `drizzle/`，派生索引库 `knowledge-index.db` 走平级独立迁移目录（含 FTS5 自定义 SQL 迁移）；数据库文件位于配置的 Host 状态目录，不放进源码目录。
4. **按失败后果验证。** 业务判定不依赖数据库；事务用真实临时文件库验证竞争、回滚和重开。未来接入 [Knowledge](07-knowledge-memory.md#三方所有权与-sqlite-存储边界) 时以独立派生库 `knowledge-index.db` 与深模块服务落地（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）：Markdown 正文归工作区，权限过滤先于返回片段和计数；索引启动失败或损坏仅降级搜索并后台单次安全自愈，不阻断 Host 与直读，重建不触碰主库持久表与写锁。

`thread_events` 为快照重建 `timelineByRun`、`systemMarkers`，并以分支来源标记判断分支命令重放。SSE 补读有窗口，不能据此裁剪整表。

借鉴 [T3 的命令提交](https://github.com/pingdotgg/t3code/blob/2d558c4dad93f59cd03b5c3c9b3372555a503c84/apps/server/src/orchestration-v2/EventSink.ts#L763-L846)是为了让回执、状态与待执行动作共同提交（并沿用 `BEGIN IMMEDIATE` 避免读写升级 `SQLITE_BUSY_SNAPSHOT`），而非照搬它的 Effect SQL 或整套 Event Sourcing。[Orca 的搜索索引](https://github.com/stablyai/orca/blob/69f26c40c9a208cba07e1c3228c7064d8848d371/src/main/ai-vault-search/session-search-database-path.ts)与 Logseq 的分批重建明确单一索引写者、按文件增量与完成后落版本；这类经验适用于可重建数据，不适用于持久业务记录。

### 项目检查协议与实现归属

共享 Schema 表达[项目绑定](03-workbench-and-tools.md#项目绑定配置)、本次采用记录、CandidateRef、检查结果与 EvidenceRef。Host 解析配置并复用现有进程、终端和浏览器执行；报告适配器只转换来源格式，不改变结论或权限。工作台负责动作声明与呈现，`rd-core` 仅计算显式研发流程的完成条件。

优先接通项目已有编译器、Lint、测试与 CI，不统一接入项目的语言或构建工具。Workloom 自身先把“Web 不直接执行 Provider”“运行核心不依赖 rd-core”等边界落实到模块接口和适用的依赖检查；再以状态测试、Provider 回放和真实浏览器场景验证恢复与资源释放。规则引用、检查入口与实际证据分开记录，未建立检查不显示为已落实。

当前实现使用 `apps/desktop` 与 `apps/server`。跨端契约在 `packages/contracts`，执行器共享接口在 `packages/provider-core`；具体驱动留在 `apps/server/src/providers/`。等到多个宿主需要复用具体驱动时，再按真实消费者提取到目标目录 `packages/providers/`。

[仓库约定检查](../../scripts/check-repo-conventions.mts)执行以下依赖限制，不覆盖完整的服务端依赖图：

- C7 按包限制依赖，例如 contracts 的运行时依赖只允许 `zod` 与 `@orpc/contract`。
- C11 禁止桌面 api 导入 features、components 或 stores；stores 不得导入 features；feature 不得导入其他 feature 或 workbench，components/ui 不得导入 workbench、features、api 或 stores。
- C22 要求跨包导入走包入口；C25 禁止服务端 `providers → runtime`、`persistence → runtime`，也禁止 `runtime → persistence` 与 `transport → persistence`；各层通过共享端口在入口装配。

## 协作编辑选型与边界

设计画布只渲染设计工作区内的 HTML / CSS 与静态 PNG，不加载矢量 SDK，不以 Yjs 维护设计副本；签字后以 `design-handoff` 交接包交给开发侧。画布边界见 [10 UI 设计画布](10-ui-design-canvas.md)，Workloom 侧的回嵌与开发侧检查见[设计编辑器边界](03-workbench-and-tools.md#设计编辑器边界)。

文档首版由 Agent 读写 Markdown 源码，人类使用 react-markdown 预览、源码切换、Diff 与反链。Tiptap/ProseMirror 职责限定为 Composer，不承担知识正文的所见即所得编辑或富文本往返保存；首版不建设这条转换链，也不以其无损往返测试作为验收条件。单人/小团队不启用文档实时协作，Yjs 13 组合留至多人阶段按实际编辑器绑定验证。

多人协作试点后置，届时采用 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定** 方向，实施时先锁定同一发布组合，再依次验证编辑、保存、恢复与多人协作。单人 Markdown 编辑与双向索引独立运行，不以实时协作为前置条件。

本地参考包版本对比快照及 AFFiNE 参考边界见[参考采纳索引](08-references.md#协作编辑本地包版本快照2026-11-17)。

## 中文全文索引不新增原生编译依赖

首版优先验证 Node.js 写入 FTS5 前的轻量 JS 中文分词预处理，查询使用相同分词与归一化规则。分词仅作用于派生索引，保留原文段落定位，不改写 Markdown。具体分词实现由真实语料试点选定，不预先锁包版本。

FTS5 内置 `trigram` 可作为子串检索候选，但其全文查询不匹配不足三个 Unicode 字符的词，不能单独承担“退款”等两字词搜索。短词须验证 JS 分词路径；若试点使用 `LIKE` 补查，还须记录扫描成本，不能把它算作索引命中性能。限制依据见 [SQLite FTS5 文档](https://sqlite.org/fts5.html#the_trigram_tokenizer)。

接入前检查实际 SQLite 构建的 FTS5 与候选 tokenizer 可用性。使用[知识专题](07-knowledge-memory.md#交付顺序与验收)的真实语料，覆盖一至两字词、三字以上词、混合中英文、别名及更新重建。首版不引入需要 C/C++ 编译的中文 tokenizer 或独立搜索服务，避免破坏一键启动。
