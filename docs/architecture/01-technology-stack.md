# 01 技术栈与构建边界

目标架构；尚未实现。架构基线：[Issue #4](https://github.com/cacayue/workloom/issues/4)；本轮优化：[Issue #23](https://github.com/cacayue/workloom/issues/23)。
[返回总览](README.md)。

下表约束 Workloom 自身，不约束接入的 ToB 项目。新/老项目通过[静态画像与 Bootstrap](03-workbench-and-tools.md#项目分析与一键启动bootstrap)选择适用能力；不因 Host 使用 TypeScript 就要求项目迁移语言、框架或目录。

| 部位 | 首选技术 | 采用理由与边界 |
|---|---|---|
| 主前端 | React + TypeScript + Vite + TanStack Router | 接近 T3；不需要 Next.js 服务端渲染 |
| UI 组件 | Tailwind + Base UI + Workloom 设计约定 | 统一键盘、焦点与可访问性；不混用多套顶层组件库 |
| 对话 | 共享 ThreadStore、流式消息、结构化工具卡片 | 普通布局和画布布局使用同一对话实现 |
| Composer | 轻量 Tiptap/ProseMirror 或受控富文本输入 | 仅承担 `@文件`、`[[文档双链`、`@Node` 选区胶囊等结构化补全 |
| 文档 | Markdown 文件 + react-markdown 预览 + 轻量源码/Diff 编辑器（CodeMirror 6 或 Monaco） | Agent 写源码；人类预览、审查与微调；首版不做 Markdown 富文本往返 |
| 设计编辑 | Sandbox HTML / 真实前端预览 + 轻量 DOM Inspector 选区批注 | 复用 Tailwind 与受控 iframe/浏览器，不新增前端框架；OpenPencil 为可选扩展 |
| 后端 | Node.js 24 系列 + TypeScript；基础设施使用 Effect | Effect 仅管理 Host 的可取消资源生命周期 |
| 应用协议 | 版本化 Schema + HTTP + WebSocket | HTTP 处理文件；WebSocket 处理命令、订阅与终端 |
| 本地数据 | SQLite WAL + 事务 + Outbox | 一个 Host 拥有数据库；副作用在事务提交后执行 |
| 成果存储 | Markdown + Git；设计与证据使用受控文件 | 文档不另建 Revision；设计快照和证据按资源类型保留 |
| 文档索引 | SQLite FTS5 + 轻量 JS 中文分词 + Markdown 链接解析 | 不新增原生编译依赖；正反向导航可重建，短词效果须验证 |
| 代码 | Git + worktree + 版本化差异 | 每个并行写任务使用独立 worktree |
| 终端 | node-pty + xterm.js | 后端拥有 PTY；前端仅显示与发送输入 |
| 浏览器 | Chromium + Playwright/CDP | 先贯通可见浏览器、接管与截图证据 |
| 后续多人协作 | Yjs 13 兼容组合 + y-websocket | 单人首版不接入；后续中央认证房间，IndexedDB 仅作本地恢复 |
| 测试 | Vitest + Provider 回放夹具 + Playwright | 分别验证规则、协议翻译和真实交互 |
| 构建与交付 | pnpm workspace；本地 Web 优先 | 服务与前端分别构建；后续 Electron 只做安装和系统桥接 |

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
| 样式与基础控件 | Tailwind CSS 负责布局与样式，Base UI 提供键盘、焦点等交互基础。项目控件按[共享设计规范](../../ui-design/system/DESIGN.md)统一按钮、输入与弹层。 | Tailwind CSS 4、Base UI、CSS 变量；shadcn 配置管理本地组件，Lucide 提供图标，CVA 与 tailwind-merge 处理样式变体和类名。 |
| 状态与通信 | 两种布局共用 ThreadStore。Host 拥有运行状态；客户端读取快照，再按游标接收 WebSocket 事件。焦点、选区和面板展开留在界面侧。HTTP 处理文件。 | 源码同时使用 Zustand 与 Effect Atom React。它们是状态实现参考，不是 Workloom 必须同时引入的两个状态库。 |
| 内容展示与编辑 | Composer 使用轻量 Tiptap/ProseMirror 或受控输入承载结构化补全；消息与文档用 react-markdown 展示。代码/Markdown 源码与 Diff 优先验证 CodeMirror 6，Monaco 为替代候选，二选一，不同时引入；仅用于高亮、审查与微调，不接 LSP、IntelliSense 或插件市场。 | Tiptap/ProseMirror 用于 Composer；react-markdown、remark-gfm、remark-math 与 KaTeX 支持展示。渲染插件按 Workloom 内容需求选取。 |
| 专用工具视图 | 默认复用 sandbox iframe 或受控浏览器预览，叠加 DOM 点选批注器；OpenPencil Core + Vue SDK 仅按需安装启用，不是 React 外壳的必选依赖。终端以 xterm.js 显示 Host 的 PTY；浏览器视图呈现受控 Chromium。工具权限由 Host 判断。 | 终端参考使用 libghostty-vt；Workloom 不因参考实现更换终端内核。 |
| 协作与恢复 | 单人首版不接 Yjs；多人阶段再验证下文的兼容组合。IndexedDB 只做本地恢复；页面重开不重发命令，也不把本地副本当作共享正文。 | 协作与持久化遵循 Workloom 自身契约，不从 T3 组件清单推导。 |
| 测试与交付 | Vitest 检查状态和规则，Playwright 检查真实路由、键盘与恢复。用构建后的页面验证静态资源及 Host 连接；本地 Web 优先，Electron 后置。 | Web 包配置单元与浏览器测试，浏览器测试使用 Playwright。 |

**参考依据。** T3 数据来自固定提交 `90a098bb4b` 的[工作区版本目录](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/pnpm-workspace.yaml)、[Web 包清单](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/package.json)与[组件配置](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/components.json)。Aceternity 是可选的局部动效参考，不替换 Base UI，也不要求引入 Next.js；选用规则见[前端开发指引](../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md)。

**如何验证这些边界。** 打开已有对话，切换布局，再刷新：应恢复同一 Thread、消息与运行状态，Provider 不应收到第二次启动。编辑文档后从源码视图读回 Markdown，确认未改动语法仍保留；切换预览不重写源文件。Composer 胶囊发送后仍应定位原来源，不向文档写入编辑器内部结构。完整交互与工具职责见[工作台与工具](03-workbench-and-tools.md)。

## 首版统一使用 TypeScript

首版自有 Host 采用 Node.js 24 系列、TypeScript 与 Effect，前后端共享命令、事件和能力描述的 Schema，确保协议定义单一。实施时优先验证单 Host 上的 Agent 执行、取消、断线重连和 Linux 部署。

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

### 项目检查协议与实现归属

共享 Schema 表达[项目绑定](03-workbench-and-tools.md#项目绑定配置)、本次采用记录、CandidateRef、检查结果与 EvidenceRef。Host 解析配置并复用现有进程、终端和浏览器执行；报告适配器只转换来源格式，不改变结论或权限。工作台负责动作声明与呈现，`rd-core` 仅计算显式研发流程的完成条件。

优先接通项目已有编译器、Lint、测试与 CI，不统一接入项目的语言或构建工具。Workloom 自身先把“Web 不直接执行 Provider”“运行核心不依赖 rd-core”等边界落实到模块接口和适用的依赖检查；再以状态测试、Provider 回放和真实浏览器场景验证恢复与资源释放。规则引用、检查入口与实际证据分开记录，未建立检查不显示为已落实。

当前脚手架（2026-11-19 核对）位于 `apps/desktop` 与 `apps/server`，workspace 尚未包含 `packages/`。根[脚本](../../package.json)已有 `dev`、`typecheck`、`build`，[Desktop](../../apps/desktop/package.json)另有 `lint`；[Server](../../apps/server/package.json)的 `test` 仍是失败占位脚本，不算测试能力。项目绑定解析器尚未实现，不据本节创建可运行配置或空目录。实施时重新核对路径、脚本与版本，按真实消费者提取共享包，不为目录对齐迁移已有代码。

## 协作编辑选型与边界

UI/UX 工作台首版默认由 Agent 生成可交互 HTML 或修改项目真实前端，人类在预览中点选 DOM 元素、批注并验收快照。文件/Git 源码为真相，不依赖 Yjs 或 `@open-pencil/collab`。复用已有目标契约中的隔离预览与浏览器能力，不表示当前产品已具备 Inspector。

`open-pencil/open-pencil`（Core + Vue SDK）仅作为按需安装的可选矢量设计插件，用于外部 `.fig`/`.pen` 交接、无限画布探索或像素级手动矢量微调；格式支持须按实际插件版本验证。启用后再验证 React/Vue 挂载，必要时用 iframe 隔离；未启用不加载 Vue SDK。默认预览与可选插件边界见[设计编辑器](03-workbench-and-tools.md#设计编辑器边界)。

文档首版由 Agent 读写 Markdown 源码，人类使用 react-markdown 预览、源码切换、Diff 与反链。Tiptap/ProseMirror 职责限定为 Composer，不承担知识正文的所见即所得编辑或富文本往返保存；首版不建设这条转换链，也不以其无损往返测试作为验收条件。单人/小团队不启用文档实时协作，Yjs 13 组合留至多人阶段按实际编辑器绑定验证。

多人协作试点后置，届时采用 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定** 方向，实施时先锁定同一发布组合，再依次验证编辑、保存、恢复与多人协作。单人 Markdown 编辑与双向索引独立运行，不以实时协作为前置条件。

本地参考包版本对比快照及 AFFiNE 参考边界见[参考采纳索引](08-references.md#协作编辑本地包版本快照2026-11-17)。

## 中文全文索引不新增原生编译依赖

首版优先验证 Node.js 写入 FTS5 前的轻量 JS 中文分词预处理，查询使用相同分词与归一化规则。分词仅作用于派生索引，保留原文段落定位，不改写 Markdown。具体分词实现由真实语料试点选定，不预先锁包版本。

FTS5 内置 `trigram` 可作为子串检索候选，但其全文查询不匹配不足三个 Unicode 字符的词，不能单独承担“退款”等两字词搜索。短词须验证 JS 分词路径；若试点使用 `LIKE` 补查，还须记录扫描成本，不能把它算作索引命中性能。限制依据见 [SQLite FTS5 文档](https://sqlite.org/fts5.html#the_trigram_tokenizer)。

接入前检查实际 SQLite 构建的 FTS5 与候选 tokenizer 可用性。使用[知识专题](07-knowledge-memory.md#交付顺序与验收)的真实语料，覆盖一至两字词、三字以上词、混合中英文、别名及更新重建。首版不引入需要 C/C++ 编译的中文 tokenizer 或独立搜索服务，避免破坏一键启动。
