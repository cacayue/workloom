# 方案对比与 MECE 分析：右侧线程级多标签工作面与本地文件预览

## 1. 背景与根因

当前 Workloom 的消息渲染（`apps/desktop/src/features/thread/message-markdown.tsx`）直接调用 `react-markdown@10.1.0`，未传入 `urlTransform` 也未自定义 `a` 组件：

1. `react-markdown` 默认的 `defaultUrlTransform` 仅放行 `http/https/irc/ircs/mailto/xmpp`，会将 `file://` 协议置空为 `""`。
2. 浏览器将 `<a href="">` 解析为当前文档 URL，导致点击 `[查看本地 HTML](file:///...)` 直接跳回当前对话页。
3. 即使放行 `file://`，在 `http://localhost:*` 页面下浏览器安全策略也会拦截直接打开本地文件。

同时，Workloom 右侧当前只有一个全局抽屉 `RightSurface`（`apps/desktop/src/components/workbench/right-surface.tsx`），仅展示 `HostOverview` 与 `ProvidersView`，尚未建立承载线程工作产物的右侧面板体系。

---

## 2. 参考项目横向对比

基于本地 `Reference/agent-runtimes/` 一手源码，对比 T3 Code、CodeG、Codex 三者在“本地文件链接处理”与“右侧面板组织”上的设计：

### 2.1 Markdown 本地文件 / `file://` 链接处理

| 维度 | T3 Code (`t3code`) | CodeG (`codeg`) | Codex (`codex` TUI) |
| --- | --- | --- | --- |
| **防拦截机制** | 自定义 `urlTransform`，通过 `rewriteMarkdownFileUriHref` 将 `file://` 改写为规范路径 | 在 mdast 阶段用 `remark-file-uri-links` 将 `file://`、Windows 盘符、根文件行号重写为 sanitize 安全路径 | Rust 侧自行解析 Markdown，按 `Web` / `TrustedFile` / `Document` 分类 |
| **渲染形态** | 自定义 `a` 组件 + 行内 `code` 路径识别 | 渲染为行内 `<button>` 文件芯片（彻底规避空 `href` 误跳），悬浮显示真实路径 | 普通本地路径仅缩短展示；启用侧边栏阅读器时作为 `ReaderLink::Document` |
| **打开策略** | 普通文件开右侧文件面板，Cmd/Ctrl+Click 调编辑器；`.html`/`.pdf` 经后端 `createAssetUrl` 生成受控 HTTP URL 并在内置 Preview 打开 | 经纯函数 `link-classify` → `resolve-link-action` 统一路由：本地文件开工作区文件面板并定位行号 | 仅白名单 `TrustedWorkspaceFile` 允许发终端 OSC 8 超链接，其余走只读侧边栏 |

### 2.2 右侧面板空间组织

| 项目 | 布局模型 | 承载能力清单 | 优缺点 |
| --- | --- | --- | --- |
| **T3 Code** | **单右侧栏 · 按线程隔离的多 Tab 工作面**（`RightPanelSurface`） | 11 种 `RightPanelKind`：`files`、`file`、`diff`、`preview`（浏览器/HTML/PDF）、`device`、`terminal`、`pull-requests`/`pull-request`、`issue`、`thread`、`linked-thread` | 结构紧凑、扩展成本低、天然按线程隔离；Tab 过多时需依赖清晰分组与关闭管理 |
| **CodeG** | **两列分离**：大内容多 Tab 区（`FileWorkspacePanel`）+ 最右侧固定窄索引栏（`AuxPanel`） | 内容区：`file`（源码 + MD/HTML/图片/PDF/Office 预览切换）、`browser`、`diff-*`；索引栏：文件树、Git 变更、Git 日志、会话详情、任务、自动化、Forge | 大屏信息密度高、目录与内容不互相遮挡；实现与布局协调复杂度高，小屏仍需退化为抽屉 |

---

## 3. MECE 原则切分

为避免右侧栏演变成职责混乱的杂货铺，采用**两层正交 MECE 切分**：

### 第一层：按「作用域（Scope）」切分（互斥且穷尽）

| 作用域 | 内容 | 归属位置 |
| --- | --- | --- |
| **全局 / 宿主级** | `HostOverview`、`ProvidersView`、全局设置、连接诊断 | 独立系统入口（顶栏弹窗 / 设置页 / 系统抽屉），不占用线程工作面 |
| **线程 / 工作区级** | 文件、MD、HTML、Diff、文件树、内置浏览器、终端、子线程 | **右侧线程级多标签工作面（按 `threadId` 独立持久化）** |

### 第二层：按「交互模型（Kind）」切分右侧工作面内部（互斥且穷尽）

| MECE 桶 | 实例基数 | 生命周期 | 承载内容 |
| --- | --- | --- | --- |
| **1. 静态文件与产物查看器 (`file` / `diff`)** | 多实例（按规范路径/Diff ID 去重） | 轻缓存、随关随毁 | 代码、**Markdown**、**本地 HTML**、图片、PDF、Diff |
| **2. 动态运行环境 (`browser` / `terminal`)** | 多实例（按会话 ID 唯一） | 活进程/页面状态，需保活与显式销毁 | **内置浏览器**（外部网页 / `localhost` dev server）、终端 |
| **3. 工作区索引导航 (`index`)** | 单例槽位 | 跟随工作区刷新 | 文件树、Git 变更列表、Issue/PR 列表（点击在 1 中打开具体对象） |
| **4. 线程元信息与并发协作 (`meta`)** | 单例或按子线程 | 跟随线程流式更新 | 会话状态/统计、子 Agent / 侧边对话 |

---

## 4. 选型结论

采用 **T3 Code 的单右侧按线程多 Tab 外框 + CodeG 的 `file` 渲染器注册表与 `Preview ↔ Source` 切换**：

1. **为什么不直接做 CodeG 式两列布局**：Workloom 当前右侧尚在起步期，先用单右侧多 Tab 容器以最小布局复杂度跑通主链路，未来若需要固定索引窄栏，可在不改 `RightPanelTab` 数据模型的前提下把 `index` 类桶拆出。
2. **为什么本地 `.html` 与 `.md` 归入 `file` Tab 而非各自独立面板**：两者本质都是以本地文件路径为唯一标识的静态产物，统一由 `file` Tab 承载并按扩展名/MIME 分发 Renderer，新增图片/PDF/SVG 时无需修改面板壳子。
3. **为什么本地 HTML 首期采用 `sandbox="allow-scripts"` + `srcDoc` 而非同源 iframe**：避免同时启用 `allow-scripts` 与 `allow-same-origin` 带来的同源逃逸风险，确保恶意或第三方生成的 HTML 无法读取 Workloom 主站 API 与 `localStorage`。
