# 01 技术栈与构建边界

目标架构；尚未实现。所属任务：[Issue #4](https://github.com/cacayue/workloom/issues/4)。
[返回总览](README.md)。

| 部位 | 首选技术 | 采用理由与边界 |
|---|---|---|
| 主前端 | React + TypeScript + Vite + TanStack Router | 接近 T3；不需要 Next.js 服务端渲染 |
| UI 组件 | Tailwind + Base UI + Workloom 设计约定 | 统一键盘、焦点与可访问性；不混用多套顶层组件库 |
| 对话 | 共享 ThreadStore、流式消息、结构化工具卡片 | 普通布局和画布布局使用同一对话实现 |
| 文档 | Markdown 文件 + Tiptap/ProseMirror 编辑视图 | 保留源码入口；先验证无损保存，再接实时协作 |
| 设计编辑 | open-pencil/open-pencil Core + Vue SDK | React 外壳挂载独立 Vue 编辑区域；保留既有编辑能力 |
| 后端 | Node.js 24 系列 + TypeScript + Effect | 借鉴 T3 的服务、流和可取消资源作用域 |
| 应用协议 | 版本化 Schema + HTTP + WebSocket | HTTP 处理文件；WebSocket 处理命令、订阅与终端 |
| 本地数据 | SQLite WAL + 事务 + Outbox | 一个 Host 拥有数据库；副作用在事务提交后执行 |
| 成果存储 | Markdown + Git；设计与证据使用受控文件 | 文档不另建 Revision；设计快照和证据按资源类型保留 |
| 文档索引 | SQLite + 全文检索 + Markdown 链接解析 | 正反向导航可重建；中文检索单独验证 |
| 代码 | Git + worktree + 版本化差异 | 每个并行写任务使用独立 worktree |
| 终端 | node-pty + xterm.js | 后端拥有 PTY；前端仅显示与发送输入 |
| 浏览器 | Chromium + Playwright/CDP | 先贯通可见浏览器、接管与截图证据 |
| 协作 | Yjs 13 兼容组合 + y-websocket | 中央认证房间；IndexedDB 仅作本地恢复 |
| 测试 | Vitest + Provider 回放夹具 + Playwright | 分别验证规则、协议翻译和真实交互 |
| 构建与交付 | pnpm workspace；本地 Web 优先 | 服务与前端分别构建；后续 Electron 只做安装和系统桥接 |

SDK 指软件开发工具包。Host 指持有执行资源的后端服务。

**具体包版本在实施 Issue 中锁定。** 上表是技术方向，不是已经验证的兼容锁文件。
Effect 负责后端资源生命周期。DSH 提供插件设计参考，首版不再加入第二套 Cordis 容器。
T3 当前终端使用 libghostty-vt。选择 xterm.js 是减少原生构建链的取舍，不是对 T3 源码的描述。

## 前端技术栈

Workloom 的 Web 客户端以 **React + TypeScript + Vite + TanStack Router** 为主线。普通布局与画布布局是同一应用的两种视图。下表区分目标选型和仅供实施时比较的 T3 做法。

| 层次 | Workloom 的选择与职责 | T3 Code 的对应做法 |
|---|---|---|
| 应用与路由 | React 渲染工作台，TypeScript 描述组件与共享契约，TanStack Router 定位工作区与对话。进入路由只读取已有状态，不启动回合。 | React 19.3、TypeScript、TanStack Router；工作台不是 Next.js 应用。 |
| 开发与构建 | pnpm workspace 内由 Vite 构建 Web 产物，与 Host 独立构建。首版不依赖服务端渲染。 | 使用 Vite Plus 1.4 的 `vp dev`、`vp build`；Workloom 不据此锁定工具版本。 |
| 样式与基础控件 | Tailwind CSS 负责布局与样式，Base UI 提供键盘、焦点等交互基础。项目控件按[共享设计规范](../../ui-design/system/DESIGN.md)统一按钮、输入与弹层。 | Tailwind CSS 4、Base UI、CSS 变量；shadcn 配置管理本地组件，Lucide 提供图标，CVA 与 tailwind-merge 处理样式变体和类名。 |
| 状态与通信 | 两种布局共用 ThreadStore。Host 拥有运行状态；客户端读取快照，再按游标接收 WebSocket 事件。焦点、选区和面板展开留在界面侧。HTTP 处理文件。 | 源码同时使用 Zustand 与 Effect Atom React。它们是状态实现参考，不是 Workloom 必须同时引入的两个状态库。 |
| 内容展示与编辑 | 消息正文以 Markdown 展示，工具结果用结构化卡片。文档编辑采用 Tiptap/ProseMirror，Markdown 文件是持久正文；先验证源码往返，再接协作。 | Tiptap/ProseMirror 用于编辑；react-markdown、remark-gfm、remark-math 与 KaTeX 支持展示。渲染插件按 Workloom 内容需求选取。 |
| 专用工具视图 | React 外壳挂载独立的 OpenPencil Vue 编辑区。终端以 xterm.js 显示 Host 的 PTY；浏览器视图呈现受控 Chromium。工具权限由 Host 判断。 | 终端参考使用 libghostty-vt；Workloom 不因参考实现更换终端内核。 |
| 协作与恢复 | 编辑器按下文的 Yjs 13 兼容组合接入。IndexedDB 只做本地恢复；页面重开不重发命令，也不把本地副本当作共享正文。 | 协作与持久化遵循 Workloom 自身契约，不从 T3 组件清单推导。 |
| 测试与交付 | Vitest 检查状态和规则，Playwright 检查真实路由、键盘与恢复。用构建后的页面验证静态资源及 Host 连接；本地 Web 优先，Electron 后置。 | Web 包配置单元与浏览器测试，浏览器测试使用 Playwright。 |

**参考依据。** T3 数据来自固定提交 `90a098bb4b` 的[工作区版本目录](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/pnpm-workspace.yaml)、[Web 包清单](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/package.json)与[组件配置](https://github.com/pingdotgg/t3code/blob/90a098bb4b5f22bb9178f1e4d129a0e09bedccbb/apps/web/components.json)。Aceternity 是可选的局部动效参考，不替换 Base UI，也不要求引入 Next.js；选用规则见[前端开发指引](../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md)。

**如何验证这些边界。** 打开已有对话，切换布局，再刷新：应恢复同一 Thread、消息与运行状态，Provider 不应收到第二次启动。编辑文档后从源码视图读回 Markdown；只检查富文本外观不能证明保存无损。完整交互与工具职责见[工作台与工具](03-workbench-and-tools.md)。

## 首版统一使用 TypeScript

首版自有 Host 首选 Node.js 24 系列、TypeScript 和 Effect。
前后端共享命令、事件和能力描述的 Schema，避免分别维护两套协议定义。
优先验证单 Host 上的 Agent 执行、取消、断线重连和 Linux 部署。
T3 是运行架构参考，不是 Workloom 产品的运行依赖。
当前使用 T3 围绕 Issue 开发，不改变 Workloom 自有 Host 的目标边界。

首版不引入 Rust 后端。只有部署明确要求不依赖 Node.js，或实测发现原生接口、资源占用或吞吐存在无法在现有栈内合理解决的限制，才重议。
如果问题只涉及单个组件，先评估局部替换，不重写整个 Host。

## 前后端分离不等于安装复杂

个人版由启动器运行一个 Host，并提供构建后的前端。
开发时前端独立热更新。部署时前端可独立托管，也可由 Host 提供。
浏览器不持有 Provider 密钥，不直接访问工作目录或执行 Shell。
页面按 Thread 读取快照，并按游标订阅后续变化。关闭页面不会向 Provider 发送停止请求。

## 目标代码边界

以下路径是实现时的边界建议，不是已存在的产品源码。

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

运行核心不依赖 rd-core 才能创建 Thread 或 Run。
文档索引服务横向服务普通模式与工作台，复用成熟解析器。
SQLite 索引与独有评论、私人记忆采用不同的清理与备份边界。

## 协作编辑版本约束

| 本地包 | 版本/依赖 | 结论 |
|---|---|---|
| @open-pencil/collab | 0.17.0-beta.4；yjs ^13.6.32 | beta 包，需固定同一 OpenPencil 发布组合 |
| Reference/Yjs/yjs | @y/y 14.0.0-rc.30 | 不是上述 yjs 13 包 |
| Reference/Yjs/y-prosemirror | @y/prosemirror 2.0.0-15；依赖 Yjs 14 RC | 不能按稳定版文档混用 |
| y-indexeddb | 9.0.12；peer yjs ^13.0.0 | 只负责浏览器本地持久化 |

协作试点推荐 **Yjs 13 + y-prosemirror 1.x + 对应编辑器绑定**。
该组合不是单人 Markdown 编辑和双向索引的前置条件。
上游仍建议多数用户采用该稳定组合。
AFFiNE 只补充文档与白板的统一工作区参考，首版不引入整套运行时。

版本表是 2026-11-17 本地参考快照，不是兼容测试结果。
实施时先锁定同一发布组合，再验证编辑、保存、恢复和协作。
参考身份见[采纳索引](08-references.md)。
