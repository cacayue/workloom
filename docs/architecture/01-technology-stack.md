# 01 技术栈与构建边界

目标架构；尚未实现。架构基线：[Issue #4](https://github.com/cacayue/workloom/issues/4)；本轮优化：[Issue #23](https://github.com/cacayue/workloom/issues/23)。
[返回总览](README.md)。

下表约束 Workloom 自身，不约束接入的 ToB 项目。新/老项目通过[静态画像与 Bootstrap](03-workbench-and-tools.md#项目分析与一键启动bootstrap)选择适用能力；不因 Host 使用 TypeScript 就要求项目迁移语言、框架或目录。

| 部位 | 首选技术 | 采用理由与边界 |
|---|---|---|
| 主前端 | React + TypeScript + Vite + TanStack Router | 接近 T3；不需要 Next.js 服务端渲染 |
| UI 组件 | Tailwind + Base UI + Workloom 设计约定 | 统一键盘、焦点与可访问性；不混用多套顶层组件库 |
| 对话 | 共享 ThreadStore、流式消息、结构化工具卡片 | 普通布局和画布布局使用同一对话实现 |
| Composer | 轻量 Tiptap/ProseMirror 或受控富文本输入 | 按范围补全 `$技能`、`/命令`、`@文件`、`[[文档双链`、`@Node` 选区胶囊等结构化补全 |
| 文档 | Markdown 文件 + react-markdown 预览 + 轻量源码/Diff 编辑器（CodeMirror 6 或 Monaco） | Agent 写源码；人类预览、审查与微调；首版不做 Markdown 富文本往返 |
| 设计编辑 | HTML + Tailwind 原型、Storybook 组件沙盒、本地实页 | 浏览器原生渲染，DesignLinter 检查目标项目源码 |
| 后端 | Node.js 24 系列 + TypeScript；基础设施使用 Effect | Effect 仅管理 Host 的可取消资源生命周期 |
| 应用协议 | oRPC HTTP + Zod；原生通道独立 | HTTP 承载跨进程命令与状态；终端保留独立 WebSocket 字节流。见 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) |
| 本地数据 | SQLite WAL + Drizzle ORM + 事务 + Outbox | 一个 Host 拥有数据库；副作用在事务提交后执行 |
| 成果存储 | Markdown + Git；设计与证据使用受控文件 | 文档不另建 Revision；设计快照和证据按资源类型保留 |
| 文档索引 | SQLite FTS5 + 轻量 JS 中文分词 + Markdown 链接解析 | 不新增原生编译依赖；正反向导航可重建，短词效果须验证 |
| 代码 | Git + worktree + 版本化差异 | 每个并行写任务使用独立 worktree |
| 终端 | node-pty + xterm.js | 后端拥有 PTY；前端仅显示与发送输入 |
| 浏览器 | Chromium + Playwright/CDP | 先贯通可见浏览器、接管与截图证据 |
| 后续多人协作 | Yjs 13 兼容组合 + y-websocket | 单人首版不接入；后续中央认证房间，IndexedDB 仅作本地恢复 |
| 测试与验证 | 核心包（`server` / `contracts` / `provider-core` / `scripts`）使用 Vitest + Provider 回放夹具；`apps/desktop` 不设自动化断言套件，改用静态护栏 + 同构 Story + `ui:inspect` + 实页验收 | 分别验证协议/迁移/并发不变量与真实页面交互（详见 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)） |
| 构建与交付 | pnpm workspace；本地 Web 优先 | 服务与前端分别构建；后续 Electron 只做安装和系统桥接 |

多标签、前进/后退历史及面板状态属于客户端导航偏好，刷新恢复后按资源 ID 重新订阅，不重发命令。底部抽屉与 Surface 终端共享 Host 的 PTY 标识、cwd 和输入租约；显式新建终端才分配另一会话。

属性写回优先复用项目解析器：JSX/TSX 定位静态属性，Vue SFC 用模板解析器定位节点，再对原文做最小范围补丁。动态表达式、映射歧义或未支持语法只读；不以文本替换猜测源码，具体依赖随项目适配验证。

SDK 指软件开发工具包。Host 指持有执行资源的后端服务。

**具体包版本在实施 Issue 中锁定。** 上表是技术方向，不是已经验证的兼容锁文件。
Effect 仅负责 Host 基础设施资源生命周期。DSH 提供插件设计参考，首版不再加入第二套 Cordis 容器。
T3 当前终端使用 libghostty-vt。选择 xterm.js 是减少原生构建链的取舍，不是对 T3 源码的描述。

## 前端技术栈

Workloom 的 Web 客户端以 **React + TypeScript + Vite + TanStack Router** 为主线。普通布局与画布布局是同一应用的两种视图。下表区分目标选型和仅供实施时比较的 T3 做法。

| 层次 | Workloom 的选择与职责 | T3 Code 的对应做法 |
|---|---|---|
| 应用与路由 | React 渲染工作台，TypeScript 描述组件与共享契约，TanStack Router 定位工作区与对话。进入路由只读取已有状态，不启动回合。 | React 19.3、TypeScript、TanStack Router；工作台不是 Next.js 应用。 |
| 开发与构建 | pnpm workspace 内由 Vite 构建 Web 产物，与 Host 独立构建。首版不依赖服务端渲染。 | 使用 Vite Plus 1.4 的 `vp dev`、`vp build`；Workloom 不据此锁定工具版本。 |
| 样式与基础控件 | Tailwind CSS 负责布局与样式，Base UI 提供键盘、焦点等交互基础。项目控件按[共享设计规范](../../ui-design/DESIGN.md)统一按钮、输入与弹层。 | Tailwind CSS 4、Base UI、CSS 变量；shadcn 配置管理本地组件，Lucide 提供图标，CVA 与 tailwind-merge 处理样式变体和类名。 |
| 状态与通信 | 两种布局共用 ThreadStore。Host 拥有运行状态；客户端通过 HTTP 读取快照，并通过单向 SSE 事件流（`GET /api/threads/:id/stream`）及游标同步增量更新（见 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md)）。焦点、选区和面板展开留在界面侧。 | 源码同时使用 Zustand 与 Effect Atom React。它们是状态实现参考，不是 Workloom 必须同时引入的两个状态库。 |
| 内容展示与编辑 | Composer 使用轻量 Tiptap/ProseMirror 或受控输入承载结构化补全；消息与文档用 react-markdown 展示。代码/Markdown 源码与 Diff 优先验证 CodeMirror 6，Monaco 为替代候选，二选一，不同时引入；仅用于高亮、审查与微调，不接 LSP、IntelliSense 或插件市场。 | Tiptap/ProseMirror 用于 Composer；react-markdown、remark-gfm、remark-math 与 KaTeX 支持展示。渲染插件按 Workloom 内容需求选取。 |
| 专用工具视图 | 三源预览复用隔离 iframe 或受控浏览器，叠加组件感知 Inspector。终端以 xterm.js 显示 Host 的 PTY；浏览器视图呈现受控 Chromium。工具权限由 Host 判断。 | 终端参考使用 libghostty-vt；Workloom 不因参考实现更换终端内核。 |
| 协作与恢复 | 单人首版不接 Yjs；多人阶段再验证下文的兼容组合。IndexedDB 只做本地恢复；页面重开不重发命令，也不把本地副本当作共享正文。 | 协作与持久化遵循 Workloom 自身契约，不从 T3 组件清单推导。 |
| 测试与交付 | `apps/desktop` 不设自动化断言套件（见 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)），以静态护栏（Tokens / C11–C18 / `storybook:build`）、同构 Story、`ui:inspect` 离屏观测与真实路由/Host 验收验证交互与恢复；共享协议纯逻辑归位 `packages/contracts` Vitest。本地 Web 优先，Electron 后置。 | 不照搬上游 Web 包单元与 Playwright spec 测试栈；改以同构 Story + `ui:inspect` + 实页验收闭环。 |

**参考依据。** T3 数据来自固定提交 `90a098bb4b` 的[工作区版本目录](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/pnpm-workspace.yaml)、[Web 包清单](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/package.json)与[组件配置](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/components.json)。Aceternity 是可选的局部动效参考，不替换 Base UI，也不要求引入 Next.js；选用规则见[前端开发指引](../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md)。

**如何验证这些边界。** 打开已有对话，切换布局，再刷新：应恢复同一 Thread 与运行状态，并从 Provider 原生历史读取消息；不可读时标明缺口。Provider 不应收到第二次启动。编辑文档后从源码视图读回 Markdown，确认未改动语法仍保留；切换预览不重写源文件。Composer 胶囊发送后仍应定位原来源，不向文档写入编辑器内部结构。完整交互与工具职责见[工作台与工具](03-workbench-and-tools.md)。

## 首版统一使用 TypeScript

首版自有 Host 采用 Node.js 24 系列与 TypeScript，Effect 仅用于 Host 基础设施。按 [ADR 0009](../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)，`packages/contracts` 对真实跨进程线协议使用浏览器安全、无副作用的 `zod` 与 `@orpc/contract` 作为单一事实源；未传输的内部契约保留纯 TS。服务端实现和 UI 元数据不进入共享契约，桌面端不依赖 Effect。实施时优先验证单 Host 上的 Agent 执行、取消、断线重连和 Linux 部署。

### Effect 仅用于 Host 基础设施

使用范围限定为进程/PTY 生命周期、Provider 流式取消、插件资源作用域与获取/释放的成对清理。业务编排、阶段规则和常规适配器保持直接的 TypeScript 与 `async/await`；资源层在边界接入，不把 Effect 类型传播到业务与前端。Provider 的协议翻译仍用普通 TypeScript，只有进程和流的资源管理使用 Effect。以此控制维护及 AI 生成代码的范式成本，不为风格统一重写简单逻辑。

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
  integrations/ | 设计、浏览器、项目管理、文档索引与记忆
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
2. **按业务动作定事务。** Runtime 通过 `SendCommandStore.accept` 受理发送。Host 先核验主体和 Thread 访问权，可先只读查回执（命中则按载荷直接返回原回执或报冲突，跳过 checkout 与执行权限重算）；仅对新命令在事务外解析 checkout、实际模型与有效权限，再进入 `BEGIN IMMEDIATE` 短写事务（配 `busy_timeout`）再次原子判重、判忙，最后一起写回执、含首次执行上下文的 queued Run、Outbox 与轻量状态变更游标事件。稳定用户载荷取 `threadId` 与用户正文/附件，不含默认模型、重算策略与 checkout；用 `runs` 上每 Thread 至多一条活跃 Run（`queued`/`running`）的部分唯一索引守住并发（未来需要移动端排队时仅放宽该索引即可）。提交后才派发，Provider 与文件/Git I/O 均不得进入写事务。读侧拆出轻列表视图与单 Thread 详情快照，均只读、不持有执行器。详见[发送、原生回合与中断恢复](02-runtime-and-providers.md#发送原生回合与中断恢复)。
3. **按领域维护表，按物理库初始化。** 在对应的 `src/persistence/<领域>/` 修改表定义和适配器，生成并审查 SQL；检查约束、索引以及 SQL 是否随打包产物可读。每个物理库只有一条有序迁移链，由 Host 执行；仓储不自行建表或升级。主状态库 `host-state.db` 走 `drizzle/`，派生索引库 `knowledge-index.db` 走平级独立迁移目录（含 FTS5 自定义 SQL 迁移）；数据库文件位于配置的 Host 状态目录，不放进源码目录。
4. **按失败后果验证。** 业务判定不依赖数据库；事务用真实临时文件库验证竞争、回滚和重开。未来接入 [Knowledge](07-knowledge-memory.md#三方所有权与-sqlite-存储边界) 时以独立派生库 `knowledge-index.db` 与深模块服务落地（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)）：Markdown 正文归工作区，权限过滤先于返回片段和计数；索引启动失败或损坏仅降级搜索并后台单次安全自愈，不阻断 Host 与直读，重建不触碰主库持久表与写锁。`thread_events` 仅作可裁剪同步游标流，不替代长期决定或审计表。

借鉴 [T3 的命令提交](https://github.com/pingdotgg/t3code/blob/2d558c4dad93f59cd03b5c3c9b3372555a503c84/apps/server/src/orchestration-v2/EventSink.ts#L763-L846)是为了让回执、状态与待执行动作共同提交（并沿用 `BEGIN IMMEDIATE` 避免读写升级 `SQLITE_BUSY_SNAPSHOT`），而非照搬它的 Effect SQL 或整套 Event Sourcing。[Orca 的搜索索引](https://github.com/stablyai/orca/blob/69f26c40c9a208cba07e1c3228c7064d8848d371/src/main/ai-vault-search/session-search-database-path.ts)与 Logseq 的分批重建明确单一索引写者、按文件增量与完成后落版本；这类经验适用于可重建数据，不适用于持久业务记录。

### 项目检查协议与实现归属

共享 Schema 表达[项目绑定](03-workbench-and-tools.md#项目绑定配置)、本次采用记录、CandidateRef、检查结果与 EvidenceRef。Host 解析配置并复用现有进程、终端和浏览器执行；报告适配器只转换来源格式，不改变结论或权限。工作台负责动作声明与呈现，`rd-core` 仅计算显式研发流程的完成条件。

优先接通项目已有编译器、Lint、测试与 CI，不统一接入项目的语言或构建工具。Workloom 自身先把“Web 不直接执行 Provider”“运行核心不依赖 rd-core”等边界落实到模块接口和适用的依赖检查；再以状态测试、Provider 回放和真实浏览器场景验证恢复与资源释放。规则引用、检查入口与实际证据分开记录，未建立检查不显示为已落实。

当前实现使用 `apps/desktop` 与 `apps/server`。跨端契约在 `packages/contracts`，执行器共享接口在 `packages/provider-core`；具体驱动留在 `apps/server/src/providers/`。等到多个宿主需要复用具体驱动时，再按真实消费者提取到目标目录 `packages/providers/`。

[仓库约定检查](../../scripts/check-repo-conventions.mts)执行以下依赖限制，不覆盖完整的服务端依赖图：

- C7 按包限制依赖，例如 contracts 的运行时依赖只允许 `zod` 与 `@orpc/contract`。
- C11 禁止桌面 api 导入 features、components 或 stores；feature 不得导入其他 feature 或 workbench，components/ui 不得导入 workbench、features、api 或 stores。
- C22 要求跨包导入走包入口；C25 禁止服务端 providers 反向导入 runtime。

## 协作编辑选型与边界

Design 工作台使用目标仓库中的 HTML / JSX / Vue 与项目样式渲染，不加载矢量 SDK，不以 Yjs 维护设计副本。组件目录、项目契约与检查器选型见[设计编辑器边界](03-workbench-and-tools.md#设计编辑器边界)。

文档首版由 Agent 读写 Markdown 源码，人类使用 react-markdown 预览、源码切换、Diff 与反链。Tiptap/ProseMirror 职责限定为 Composer，不承担知识正文的所见即所得编辑或富文本往返保存；首版不建设这条转换链，也不以其无损往返测试作为验收条件。单人/小团队不启用文档实时协作，Yjs 13 组合留至多人阶段按实际编辑器绑定验证。

多人协作试点后置，届时采用 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定** 方向，实施时先锁定同一发布组合，再依次验证编辑、保存、恢复与多人协作。单人 Markdown 编辑与双向索引独立运行，不以实时协作为前置条件。

本地参考包版本对比快照及 AFFiNE 参考边界见[参考采纳索引](08-references.md#协作编辑本地包版本快照2026-11-17)。

## 中文全文索引不新增原生编译依赖

首版优先验证 Node.js 写入 FTS5 前的轻量 JS 中文分词预处理，查询使用相同分词与归一化规则。分词仅作用于派生索引，保留原文段落定位，不改写 Markdown。具体分词实现由真实语料试点选定，不预先锁包版本。

FTS5 内置 `trigram` 可作为子串检索候选，但其全文查询不匹配不足三个 Unicode 字符的词，不能单独承担“退款”等两字词搜索。短词须验证 JS 分词路径；若试点使用 `LIKE` 补查，还须记录扫描成本，不能把它算作索引命中性能。限制依据见 [SQLite FTS5 文档](https://sqlite.org/fts5.html#the_trigram_tokenizer)。

接入前检查实际 SQLite 构建的 FTS5 与候选 tokenizer 可用性。使用[知识专题](07-knowledge-memory.md#交付顺序与验收)的真实语料，覆盖一至两字词、三字以上词、混合中英文、别名及更新重建。首版不引入需要 C/C++ 编译的中文 tokenizer 或独立搜索服务，避免破坏一键启动。
