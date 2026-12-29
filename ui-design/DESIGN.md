# Workloom Design System (`DESIGN.md`)

> 适用范围：Workloom Web / Desktop 客户端（桌面级工程工作台：统一对话工作台、项目与待办、领域知识库、Pull requests 及 ADR 0022 回嵌画布）。
> 美学体系：**Loom Atelier（织机暗房 · 精密版画工坊）** — 瑞士光学仪器的亚像素秩序 × 档案版画工坊的温润材质与克制朱砂信号（创世种子 `652v42vc57v2578596bd455`）。
> 技术实现基准：Tailwind CSS v4 + `@base-ui/react` + `motion/react` + Lucide Icons（辅以少量内联定制 SVG 徽标）+ CVA (`class-variance-authority`) + `tailwind-merge`。

工作台画面在 [Storybook 离线评审包](README.md)中审阅。以 `Workbench`、`Features`、`UI` 中的生产组件 Story 对照现行实现，尚未上线的未来空间在 `Design-Only` 单独评审。本文件是全仓 UI/UX 视觉、交互与 Token 的**唯一可执行真值**。

---

## 1. 设计原则

1. **Agent 生产，人类决策**：界面不是给人类手工填表、拖拽看板或画图用的，而是为了让人在 30 秒内看懂上下文、拍板决策、批注偏差并完成验收。
2. **工作台而非网页后台**：采用 IDE / 终端级的**顶栏上下文面包屑 + 分屏（Split）+ 辅助面板（Surface）**空间组合（文档、Diff、预览等辅助对象的多标签归入右侧 Surface 或独立知识库空间），以 **Loom Obsidian** 玄武岩暗房与 **Loom Vellum** 档案棉纸建立独立品牌辨识度，拒绝传统 SaaS 的全屏切页与“盒子套盒子（Boxitis）”。
3. **状态诚实（State Honesty）**：
   - 严格区分「工具执行成功」与「业务验收通过」。
   - 严格区分「已提交（HEAD）」与「未提交修改（Uncommitted）」。
   - 严格区分「设计工作区画板版本」与「开发侧代码候选（`CandidateRef`）」。
   - 外部写入超时或中断时，如实展示「结果未知 / 已中断」，绝不伪装成成功或静默重试。
   - 写入已确认、随后读取失败时，保留所属对象的操作结果，标明哪些数据未更新。重试只重读；旧数据不足以判断时，暂停依赖它的操作。
4. **零解释性废话（Clean Product Copy）**：界面只呈现真实业务数据与工程状态，**严禁**将底层实现原理或引导文案漏进 UI（如“SQLite 虚拟节点映射明细”、“零物理目录侵入”、“(点击卡片直达正文)”等）。
5. **零原生破绽与键盘优先**：所有弹层、菜单、选择器、分段开关与列表导航统一基于 `@base-ui/react` 原语实现，全仓零原生 `<select>`，保证完整的键盘可达性、清晰焦点态与无闪烁物理手感。

从入口走到第一次成功，再挑最容易误判的一步改变条件。用户在操作前能判断对象和后果，等待时知道是否需要介入，返回后能确认结果或继续恢复。按风险查[体验设计问题与术语](ux-reference.md)，无需逐条打分。

---

## 2. 色彩系统（Color Tokens）

### 2.1 双主题材质主权（Loom Obsidian / Loom Vellum）与五级光学深度栈

支持双主题一键无闪烁切换，彻底退役旧竞品命名（`Orca Dark / T3 Light`）：

- **Loom Obsidian（织机曜石 · Dark-first 默认主题）**：沿 42° 暖矿色相轴微调的温润玄武岩碳墨基底，低眩光、高阅读耐力，以极克制的暖白镜面微光边托出精密仪器层次。
- **Loom Vellum（织机棉纸 · Light 主题）**：高克重档案棉纸与漂白棉浆工作面，配深炭铁墨字色与版画矿物印泥色，消除刺眼纯白与冷灰拼装感。
- **持久化兼容**：持久化键保持 `localStorage['workloom-theme']`（合法值 `'dark' | 'light'`，缺省或非法值一律回落 `'dark'`，由 `index.html` 首屏内联脚本同步设置 `data-theme` 与 `<meta name="color-scheme">`），零破坏兼容已有用户状态。

深浅双主题所有前景文字、品牌信号色与五组状态色在 `--bg-canvas`、`--bg-surface`、`--bg-subtle`（及 `--bg-elevated`）上均须满足线性化 sRGB 对比度 **>= 4.5:1**（C14 硬门禁）；带 `-soft` 淡底的徽章须先按 gamma sRGB 合成后再线性化计算，不以四舍五入值判定。具体数值以[§9 设计 Token 契约](#9-设计-token-契约)的 `yaml design-tokens` 为唯一机器真值。

界面摒弃纯平死灰堆叠，严格划分 **五级光学深度栈（Elevation L0–L4）**：

| 层级 | 名称 | 核心材质与令牌组合 | 适用表面 |
| --- | --- | --- | --- |
| **L0** | **Floor（底层槽板）** | `--bg-canvas` | 44px 常驻图标轨、应用底板、侧栏槽底、嵌套次级槽区 |
| **L1** | **Workplane（主工作面）** | `--bg-surface` + `1px --border-hairline` | 对话主工作区、228px 上下文面板、文档阅读面、右侧 Inspector |
| **L2** | **Instrument（仪器控件面）** | `--bg-elevated` + `1px --border-hairline` + 顶部 `1px --border-specular`（可选凹槽 `--border-recessed`） | 卡片、代码块、Composer 外壳、激活态分段胶囊、内嵌输入框 |
| **L3** | **Floating Surface（悬浮交互面）** | `--bg-elevated` + `--shadow-popover` + `1px --border-hairline` + 顶部 `--border-specular` | 模型三栏浮层、右键菜单、下拉 `Select`、命令面板、悬停详情卡 |
| **L4** | **Modal & Scrim（模态与遮罩层）** | `--overlay` 遮罩（配合 `inert` 锁定底层）+ `L3` 弹窗 / 全高抽屉 | 设置页弹窗、添加/项目设置面板、确认对话框、`< 768px` 窄屏全高抽屉 |

### 2.2 中性色与微光材质（Surface, Border & Optical Depth）

| Token | 用途 |
| --- | --- |
| `--bg-canvas` | L0 最底层应用背景、常驻图标轨、底槽 |
| `--bg-surface` | L1 主工作区、对话区、左侧上下文面板、右侧 Surface |
| `--bg-elevated` / `--bg-subtle` | L2/L3 输入框、浮层菜单、代码块、卡片与折叠次级表面 |
| `--bg-hover` | 列表项悬停、透明按钮悬停 |
| `--bg-active` | 选中项背景阶跃（取代浅色发虚投影） |
| `--border-hairline` | 面板分割线、卡片与控件默认 `1px` 极细边框 |
| `--border-strong` | 拖拽分割条、输入框聚焦态柔和边框（取代刺眼亮白/亮蓝框） |
| `--border-specular` | **顶部 `1px` 镜面微光边**：用于 L2 仪器卡、Composer 与 L3 悬浮面顶缘，赋予金属/纸脊般的物理厚度 |
| `--border-recessed` | **凹槽内衬边**：用于分段控件滑槽、搜索槽与嵌入代码容器内缘，与镜面边形成凹凸对比 |
| `--tree-guide` | 树形层级垂直引导线 |

### 2.3 文本色与高对比主操作色（Text & Ink Action）

| Token | 用途 |
| --- | --- |
| `--text-primary` | 正文、标题、核心数据（Loom Obsidian 暖骨白 / Loom Vellum 深炭墨） |
| `--text-secondary` | 次要说明、时间戳、辅助标签、默认焦点环基准色 |
| `--text-muted` | 占位符、禁用态、物理路径前缀（严格保证 >= 4.5:1 可读性） |
| `--ink-bg` | **高对比单色主按钮背景**（采纳方案、验收通过、允许本次、发送 `↑`；Tailwind `bg-ink` 仅用于背景） |
| `--ink-hover` | 主按钮悬停态背景 |
| `--ink-fg` | 主按钮文字/图标色（`text-ink-fg`） |

### 2.4 品牌信号色与低饱和矿物状态色（Brand Signal & Semantic Status）

弃用刺眼高饱和纯色块，引入 Workloom 专属品牌信号色 **Loom Vermilion（织机朱砂铜）** 并保留五组克制的低饱和矿物状态色，仅用于状态锚点、脉冲圆点、状态文字与极淡底色（`10%–12%`）：

`--accent-{signal,sage,amber,danger,stale,blue}-soft` 分别提供对应淡背景，全量满足 C14 对比度要求。

| 语义 | Token | 适用场景 |
| --- | --- | --- |
| **Brand Signal（织机朱砂铜）** | `--accent-signal` | **Workloom 品牌唯一信号锚点**：品牌徽标焦点、阻塞级审批卡/高危待决策脉冲点、当前阅读大纲轨微亮标记（严禁大面积铺底） |
| **Verified / Running（铜绿 / 鼠尾草绿）** | `--accent-sage` | 运行中呼吸点与流光、单测通过、验收通过证据 |
| **Decision / Pending（古铜赭石）** | `--accent-amber` | 待决策提示、未提交修改、未发送草稿温润底色、索引未同步 |
| **Danger / Rollback（印泥暗红）** | `--accent-danger` | 拒绝审批、回滚文档、断链告警、文件写入冲突、危险删除确认 |
| **Unknown / Stale（烟岚淡紫）** | `--accent-stale` | 外部写入结果未知（待核对 Reconciliation）、历史 Commit 只读视图 |
| **Inspector Focus（青灰蓝）** | `--accent-blue` | 仅用于画布选区框与极少数信息级提示 |

### 2.5 辅助、草稿层级与 Tailwind v4 映射 Token

`apps/desktop/src/styles/tokens.css` 由 `pnpm tokens:sync` 编译生成，包含草稿卡柔和层级变量（`--bg-draft`、`--bg-draft-hover`、`--bg-draft-active`、`--border-draft`、`--border-draft-active`）、模态遮罩（`--overlay`）以及 `--kbd-bg`、`--dot-grid`、`--popover-shadow`、`--composer-shadow`、`--scrollbar-thumb`、`--scrollbar-track`。

通过 `@theme inline` 暴露 Tailwind v4 语义类：背景/文本/边框（`bg-canvas`/`bg-surface`/`bg-elevated`/`bg-subtle`/`bg-hover`/`bg-active`/`bg-draft*`、`border-hairline`/`border-strong`/`border-specular`/`border-recessed`/`border-draft*`、`text-primary`/`text-secondary`/`text-muted`、`bg-ink`/`text-ink-fg`/`bg-ink-hover`）、信号色与五组矿物色及 `-soft`（`*-signal*`/`*-sage*`/`*-amber*`/`*-danger*`/`*-stale*`/`*-blue*`）、阴影（`shadow-popover`/`shadow-composer`）、同心圆角（`rounded-sm`/`rounded-md`/`rounded-lg`/`rounded-composer`）与完整双轨字阶。

---

## 3. 排版与双轨字阶（Editorial + Precision Typography）

- **无衬线字体（UI 与正文）**：`--font-sans`（通过 `@fontsource-variable/inter` 离线打包，零外部字体 CDN）。
- **等宽字体（工程数据强制使用）**：`--font-mono`（通过 `@fontsource-variable/jetbrains-mono` 离线打包）。
  - **强制等宽场景**：文件路径、Git 分支 / Checkout / Commit、Worktree 槽位 ID、Run ID、Provider 名称、终端输出、代码 Diff、时间戳与统计数字（统一启用 `tabular-nums`）。

解除旧版全站锁死 `11–15px` 的平坦感，建立 **Editorial（编辑部展示轨）+ Precision（工程精密轨）** 双轨字阶：

| 轨道 | Token | 字号 / 行高 / 字重 | 适用场景与字距约定 |
| --- | --- | --- | --- |
| **Editorial** | `text-display` | `24px / 30px / 600` | 活态首屏（Live Workspace Brief）主问候、领域知识库概览页主标题、空态大标（配合 `tracking-tight`） |
| **Editorial** | `text-heading` | `18px / 26px / 600` | 决策卡主标题、关键进度/统计核心指标、设置/模态大标题（配合 `tracking-tight`） |
| **Precision** | `text-page-title` | `15px / 22px / 600` | 顶栏上下文主标题、目标组标题、面板顶栏 |
| **Precision** | `text-section` | `13px / 20px / 600` | 卡片小节标题、设置分组标题、右侧工具面小节 |
| **Precision** | `text-body` | `13.5px / 22px / 400` | 对话正文、Markdown 渲染正文、文档正文 |
| **Precision** | `text-ui` | `13px / 18px / 500` | 按钮、Tab、分段开关、导航条目、表单标签 |
| **Precision** | `text-meta` | `12px / 16px / 400` | 路径、状态徽章、反链摘要、工具单行时间轴 |
| **Precision** | `text-micro` | `11px / 14px / 500` | `<Kbd>` 快捷键提示、计数角标、底栏遥测数据 |

---

## 4. 全局工作台骨架（Workbench Shell）

基准栅格为 **4px**。所有视图共享同一工作台壳与 `ThreadStore`，切换对话保留各自输入草稿与滚动位置。全仓统一壳层几何真值：**`44px` 常驻图标轨 + `228px` 可折叠上下文面板 + `40px` 顶栏上下文面包屑 + `320px–680px`（默认 `400px`）右侧可拖拽 Surface**。

### 4.1 顶栏（Top Bar，高 `40px`，`border-b`）
- **当前上下文**：展示项目徽标、项目名 / 线程标题（通用对话显示「无项目 / 线程标题」），长标题单行截断，悬停可读全文。
- **顶栏减负纪律（消除整行灰字横条）**：
  - 对话态右侧提供「`收尾会话 / 取消收尾`」按钮。存在运行中或待核对阻塞导致按钮禁用时，**严禁在顶栏下方切出一条占整行的灰字说明横条**（如「运行结束或停止后可收尾。」）；将原因收口为该禁用按钮的 Tooltip 或顶栏右侧极轻内联状态微标，归还垂直工作区黄金空间。
  - 仅当会话处于影响全局输入行为的状态（如「已收尾，发送新消息将自动恢复活跃」或「Host 断连重连中」）时，允许在顶栏下方呈现带语义色点的紧凑状态条。
- **画布与布局控制**：支持画布的线程于顶栏承接 `[ 对话 | 画布 ]` 布局切换，不另叠一层独立上下文栏；侧栏折叠时左侧显示展开入口（`⌘B`），右侧保留 Surface 开关（`⌘\`，终端上线后按需并列 `⌘J`）。对话不设多标签；文档、Diff、预览等辅助对象的多标签归入右侧 Surface 或独立知识库空间。

### 4.2 左侧导航（双层结构：`44px` 常驻全局图标轨 + `228px` 可折叠上下文面板）
- **`44px` 常驻全局图标轨（`L0 Floor` · `bg-canvas`，`border-r`）**：不受 `⌘B` 折叠影响，随时一键切换一级空间：
  - **顶部品牌徽标**：克制几何织机徽标，点击返回最近活跃对话。
  - **上半区（4 个一级空间图标，未上线空间按里程碑隐藏）**：`对话与执行`（有运行中线程时右上角带铜绿呼吸点）、`项目与待办`（待处理数 > 0 时带极简朱砂/琥珀数字角标）、`领域知识库`、`Pull requests`。
  - **下半区（系统控件）**：`Provider 诊断`（带 Host / Provider 健康状态点，当前打开设置「系统与存储」，见[诊断与实例](README.md#诊断与实例)）、`Usage`（用量统计）、`主题切换`（`Loom Obsidian` / `Loom Vellum`）、`设置`（设置弹窗）。
- **`228px` 可折叠上下文面板（`L1 Workplane` · `bg-surface`，`border-r`，受 `⌘B` 控制）**：按当前激活空间动态切换两套内容，消除双侧边栏嵌套：
  - **窄屏（`< 768px`）全高抽屉零穿帮契约（L4）**：窄屏展开时必须全高覆盖视口（`inset-y-0`），下方附 `--overlay` 遮罩层并锁定主区域 `inert`，点击遮罩或按 `Esc` 关闭并还焦；**抽屉打开后自动聚焦首个控件时严禁自动弹出 Tooltip**（见 §7）。
  - **模式 1（对话 / 待办 / PR 空间）**：
    - **顶行（高 `40px`）**：侧栏折叠开关、Workloom 品牌名与历史后退 / 前进。
    - **操作行（高 `40px`）**：搜索、筛选与分组菜单（`按项目分组 / 按时间平铺` + `全部活跃对话 / 仅显示运行中`）、顶部「添加项目」入口（接入已有目录 / 新建本地目录含 `git init`）与新建对话（普通点击新建通用对话，`Shift+点击` 沿用当前项目）。
    - **侧栏卡片统一语法（终结浅色发虚投影冲突）**：废除浅色模式下选中项发虚的 `drop-shadow` 卡片与裸行混排；全侧栏统一以 **背景阶跃 + `1px` 精细边框 / 左侧 `2px` 信号细线** 区分五种状态：
      1. `普通`：透明底，悬停浮现 `--bg-hover`；
      2. `选中`：`--bg-active` 阶跃底色（配合 `MotionMenuHighlight` 弹簧滑动背板）+ `1px --border-hairline`（亮色不用模糊投影）；
      3. `未发送草稿`：暖赭石极淡底色（`--bg-draft`，默认无硬描边，选中态微现 `--border-draft-active`），置顶呈现；
      4. `运行中`：右侧铜绿脉冲点 + 非活跃运行行标题带离屏暂停且遵守 `prefers-reduced-motion` 的微光扫掠；
      5. `待决策 / 阻塞审批`：左侧 `2px` 或右侧朱砂铜（`--accent-signal`）锚点，优先级高于普通运行与未读态。
    - **置顶与主列表**：草稿下方按最近钉选顺序展示跨项目置顶工作集（带项目徽标、项目名与 Pin 图标，遵守搜索与运行态筛选，不在主列表重复）。主列表默认按项目分组（全部 `active` 已登记项目常驻展示，含 0 线程空项目；置顶顺序与折叠态本地持久化），可切换为按时间平铺。折叠组聚合状态点按 `待处理 > 未读失败 > 未读完成 > 执行中` 优先级提示；组头与线程行右键菜单能力保持完整（新建对话、置顶、收尾、重命名、标为未读、复制子菜单、项目设置与软归档）；全侧栏仅挂载单一共享悬停详情卡，配合 `150ms` 悬停 / `0ms` 按下意图预取（12 槽 LRU）。
    - **已收尾抽屉与底栏撤回条**：固定在底部，默认折叠。收尾同步解除钉选；底栏空闲区嵌入无遮挡、无高度跳动的撤回提示条（Undo），支持收尾（`unsettle`）与软归档（`restore`）一键撤回。
  - **模式 2（领域知识库空间）**：直接挂载知识库目录（`项目知识 | 全局经验库`、FTS5 检索、`领域树 | 文件目录`、三级 DDD 树与底部 `断链` 诊断条），消灭知识库双侧边栏。

### 4.3 右侧统一工具面（Surface，默认宽 `400px`，支持 `320px–680px` 拖拽及收起，`border-l`）

[成员协作：场景、组件与签字范围](README.md#成员协作)
- **当前接线**：[右侧检查器](README.md#界面地图)查看文件和 Diff。[诊断按钮](../apps/desktop/src/components/workbench/workbench-shell.tsx)已改到设置，实例开关在「服务商」。旧「运行概览 / Provider 详情」返回原卡片的焦点要求保留为历史设计依据，不代表现有入口或新签字。
- 随工具面能力扩展，在 `对话` 布局未打开具体工具时呈现 **「Open a surface」快捷键启动器**，支持单键瞬切：
  - `B` **UI/UX 预览**：关联视图与设计基线预览；
  - `D` **代码与规则 Diff**：审查变更与单文件回滚；
  - `K` **关联知识**：随当前 Thread 联动的单篇文档与反链，右上角提供 `↗ 在知识库中打开` 直达全局视图；
  - `T` **终端**：绑定当前 Worktree 的受控终端；
  - `S` **子 Agent / 旁路分屏**：将并发运行的子 Worker 线程并排钉在右侧监控。
- **右侧 Diff Inspector 响应式空间契约**：
  - **窄宽模式（面板宽 `< 560px`）**：禁止把 `180px` 文件树与代码区硬塞在同一行导致文件名与代码双双截断；默认将文件树收敛为可一键展开/收起的头部抽屉或紧凑文件选择器，代码区独享完整宽度。
  - **宽屏模式（面板宽 `>= 560px`）**：允许文件树与代码 Diff 并排展示。
  - **长行溢出反馈**：代码长行支持平滑横向滚动，右侧边缘叠加柔和底色渐隐遮罩提示存在未展示内容，严禁无提示硬裁切。

### 4.4 底部终端抽屉与设置弹窗（Bottom Terminal & Settings Shell）
- **底部终端抽屉**：通过 `⌘J` 或顶栏按钮在主工作区下方拉起/收起，不遮挡左侧栏；未展开时中间与右侧工作区直达窗口底部边缘。
- **设置弹窗（L4 Modal）零破绽契约**：
  - **主题与二选一偏好**：主题切换（`Loom Obsidian` / `Loom Vellum`）、发送行为等离散选项统一采用 `SegmentedControl`（带凹槽 `--border-recessed` 与 `MotionMenuHighlight` 滑动背板），废除分离方角双按钮拼装感；
  - **零原生下拉**：语言、权限档位、默认模型等下拉统一使用 `@base-ui/react` `Select`（L3 浮层），全设置页零原生 `<select>`；
  - **单项重置退让**：设置项重置动作（`↺`）对齐行尾操作区或仅在偏离默认值时柔和显现，不紧贴标题右侧造成视觉噪音；
  - **设置导航**：按[工作台精修 v2](../docs/plans/2026-12-23-workbench-polish/PLAN.md#签字与采用)，设置容器不足 640px 时顶部导航自动换行，末项图标与文字完整可见；达到 640px 时采用左侧纵向导航。

---

## 5. 核心视图布局规范

### 5.1 项目与待办（Agent-First · 左右 Master-Action 分栏）
彻底砍掉传统看板（Kanban）与三级敏捷术语（Epic / Story / Sprint），严禁上下堆叠挤压首屏；切入本视图时**自动折叠左侧 `228px` 对话列表面板**（仅保留 `44px` 图标轨，切回对话/知识库时自动恢复，期间仍可通过 `⌘B` 手动展开）：
- **左主区（约 60% 宽，独立滚动）— 目标清单**：
  - **顶栏项目切换**：`目标清单` 标题左侧提供 `[ 📁 项目名 ▾ ]` Base UI `Select` 下拉（与知识库、Composer 共享 `activeProject` 与按项目独立记忆的 `lastWorktreeByProject`），切换后联动更新目标清单、进度统计与活跃 Worktree 槽位条。
  - **活跃 Worktree 槽位条**：位于顶栏下方，以横向胶囊条展示当前项目所有非只读活跃分支（`全部 (N)` + 各 Worktree 胶囊，含矿物状态圆点、等宽 `id · branch` 与截断的 Feature 简要说明，悬停展示完整摘要）。点击胶囊双向过滤左侧目标清单与右侧「待我处理」卡片，再次点击或点 `全部` 恢复全量。
  - 严格两层结构：**`大目标（text-heading / text-page-title + 绑定项目与 DDD 领域 + 自动汇总进度条） → 推进项`**，以清晰状态色徽与 `tabular-nums` 统计消除通篇灰底套灰框的视觉贫血。
  - 推进项仅保留极简状态：`未开始（派发 Agent）`、`Agent 运行中`、`待决策 / 待验收`、`已验收`。处于 `运行中`、`待决策`、`待验收` 的推进项显式标注等宽 Worktree 微徽标（如 `wt-1`，悬停展示分支与 Feature 说明）；点击 `处理决策 / 去验收` 平滑定位并高亮右侧对应卡片。
  - **派发 Agent 锚定浮层（L3）**：点击未开始推进项的 `派发 Agent` 弹出极简浮层，支持「**新建独立 Worktree**（默认推荐，预填分支名与可编辑的一句话 Feature 说明）」或「**复用已有 Worktree**（2 行排版列出当前项目非只读分支，默认选中该项目上次使用的 Worktree）」。确认派发后按统一 Thread 结构创建并打开新对话，同步更新槽位条与级联记忆。
- **右固定栏（`380px–420px`，独立滚动）— 待我处理**：
  - 顶部提供 `当前项目 | 跨项目` 分段切换与 `全部 | 待决策 | 待验收` 状态过滤，并行多项目时不漏看其他项目阻塞卡。
  - 聚合跨 Thread 的**待决策卡片**与**待验收卡片**（完整结构与 30 秒拍板视觉分级见 §6.3），元信息行统一标注完整来源（如 `66Cafe · wt-1 · fix/partial-refund · codex`）；全部清空后收敛为单行安静状态。

### 5.2 领域知识库（复用 `228px` 左侧上下文面板 · 严格三级 DDD 树）
- **目录与检索（直接复用左侧 `228px` 上下文面板，主视图不再出现双侧边栏嵌套）**：顶部 `项目知识 | 全局经验库` 分段切换；处于 `项目知识` 模式时，下方紧贴一行紧凑的 **`[ 📁 项目 ▾ ] [ ⎇ wt-1 ▾ ]`** 级联上下文选择器（共享 `activeProject` 与 `lastWorktreeByProject`，Worktree 下拉采用 2 行排版展示分支名与 Feature 简要说明）。其下为 FTS5 实时检索 + `领域树 | 文件目录` 视图切换 + 底部极简维护诊断（如 `断链 (1)`）。
  - **分支状态联动**：未提交圆点（`dirty`）仅在对应开发分支展示；切至 `main (只读)` 时隐藏未提交圆点，并在中栏顶栏标明 `只读 HEAD` 态。
  - **严格三级缩进 DDD 树（带 `--tree-guide` 垂直引导线与逐级折叠）**：
    - **Level 1（业务领域）**：按当前项目动态加载领域树；点击领域行本身直接打开领域概览页，**严禁**在子节点中混入“领域概览”项。
    - **Level 2（逻辑分组）**：`业务规则`、`接口合约`、`交互规范`、`排障经验` / `架构文档`。
    - **Level 3（具体文档）**：挂在分组下，行尾仅用微弱圆点标记当前开发分支的未提交变更。
- **中栏（宽屏阅读区）**：
  - **选中领域 → 编辑部风格领域概览页**：采用 `text-display`（`tracking-tight`）领域主标题 + 等宽领域编码 + 当前 checkout/只读标识 + 一句话职责 + 单行紧凑元信息（聚合根 / 上游 / 下游）+ 按分类列出的文档清单（右侧等宽字体顺带标注物理 Git 路径）。
  - **选中文档 → 正文区**：顶栏展示领域面包屑、路径与当前分支/只读态，支持 `预览 | 源码 | Diff` 分段切换 + `以此文档发起对话` 按钮（携带上下文新建对话）。
- **右栏（关系与溯源）**：出链、反链与关联 Thread / Issue（均可点击直达）。

### 5.3 统一对话工作台（Unified Thread Workbench）

[成员协作：场景、组件与签字范围](README.md#成员协作)
彻底消除「普通对话 / 研发流程 / UI/UX」三个互斥执行视图，所有对话共享同一 `ThreadStore`、消息流与输入草稿：
- **上下文与视图切换**：常规对话上下文直接收敛在 `40px` 顶栏面包屑（`项目名 / 线程标题` 或 `无项目 / 线程标题`），不另叠二级说明横条；启用可选 UI/UX 工作台插件时，支持画布的线程可于顶栏切换 `[ 对话 | 画布 ]`，原地切入「上方 58% 画布 + 下方 42% 原对话」分屏，**切换时不丢聊天记录与草稿**；`对话` 布局下可通过顶栏 `⌘\` 展开右侧 Surface。
- **活态首屏（Live Workspace Brief · Draft Hero 升维）**：
  - 告别通用聊天框公模：新会话草稿垂直居中呈现 `LiveWorkspaceBrief` + 统一 `UnifiedComposer`。
  - **未绑定项目态**：展示克制织机品牌徽标 + `text-display` 简洁问候 + 高频起手动作胶囊与快捷项目绑定入口。
  - **已绑定项目态**：展示当前项目与分支的工程活态势（活跃 Worktree 槽位摘要、未提交改动计数与最近待处理信号），一目了然即可发令。
- **对话流、精密大纲轨、运行时间线与操作去重**：
  - 居中最大可读宽度 `760px`。用户消息采用右对齐轻量气泡（`bg-subtle`、`rounded-xl`、`max-w-[80%]`）。
  - **消息流与代码块操作去重**：代码块自带头部复制按钮时，助手回复底部的轻量操作条仅在悬停/键盘聚焦或回合末尾以单行低调形态呈现，消除代码块复制与消息复制两个图标紧贴漂浮的重复感。
  - **精密游标大纲轨（`ProgressiveOutlineRail`）**：长对话一侧挂载极细刻度大纲轨，悬停展开回合微标题气泡，点击带阻尼平滑滚动至对应回合，当前阅读回合以朱砂铜（`--accent-signal`）微亮标识。
  - **运行时间线「织机节拍」与成果摘要胶囊**：每轮运行头展示状态点、中文阶段/结果与实时/总耗时（如 `已完成 · 耗时 48 秒`）及可折叠 `运行详情 >`（Run/Attempt ID、Provider、分支与路径）；执行中呈现极克制的微光脉冲轨，连续多步过程自动合并为可折叠「`查看 N 步过程 >`」（运行中默认展开，完成后默认折叠），回合结束后收敛为紧凑**成果摘要胶囊**（总耗时 + `+N -M` 变更条 + 一键打开右侧 Diff Surface）。
  - **Turn 级配置热切与交接提示**：相邻回合变更模型、推理强度或服务档位时，于时间线插入最小差量分割线（如 `推理强度：中 → 高`）；切换 Provider 实例时于输入框上方提示 `Context handoff · A → B`。
  - **内联运行时请求与研发流卡片**：操作审批卡（§6.3 阻塞级三级权重）、结构化问答（`1–9` 快捷选择、多选与自定义输入）、可折叠「采用上下文」元信息行，以及决策卡 / 验收证据卡（§6.3）按需内联呈现并与「项目与待办」双向同步。
- **画布布局（Canvas Split — 对齐 ADR 0022）**：
  遵循 [ADR 0022](../docs/decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 与 [10 UI 设计画布与设计交接管道](../docs/architecture/10-ui-design-canvas.md)，彻底废除旧版「`[ 原型 | 画廊 | 实页 ]` 三源切换 + 画布内 `@shadcn/lint` 门禁 + 右侧 248px AST 生产源码直写」耦合模型：
  - **独立内核与单缝回嵌**：画布由独立工具 `design-studio`（`@xyflow/react` 无限画板内核）经单一接口 `WorkloomThreadStudioAdapter` 回嵌至 `[ 对话 | 画布 ]` 布局；未启用 UI/UX 工作台插件时不出现入口。
  - **两种中立原语与只读风格注入**：画布仅识别 **(1) HTML + CSS 沙盒画板**（`0→1 / 1→N` 方案探索，带 `data-role` / `data-slot` 语义标记）与 **(2) PNG 对比画板**（真机/目标栈截图与基准图并排比对）。风格仅通过**只读注入** `DESIGN.md`、`tokens.css` 与语义组件角色清单约束，不读写目标仓库源码，不加载框架探针或生产运行时。
  - **画布三态与对称控件**：顶部仅保留画板选择、`L1` Current/Previous 对比切换、画布三态分段器 **`[ 画布态 | 审阅态 | 交互态 ]`**（默认/按住 `Space` 为画布态平移缩放；审阅态单击 `<4px` 拾取 `data-slot`/`data-role` 与 DOM 路径，拖拽 `>=4px` 在外壳绘制归一化区域框并连续编号 `#1..#N`；`I` 键进入交互态穿透试用）及 **`[ 导出交接包 → ]`**。
  - **单回合批注合并与低内存三层历史**：同一画板产生的 `#1..#N` 批注合并为单个 `AnnotationBundle`（回嵌态作为 `@Node` 选区胶囊入 Composer 草稿，不自动发送），由单个 Agent 回合改稿；历史严格分层为 **L1 热对比（`N=2` Current / Previous）**、**L2 决策日志（`spec.md`）** 与 **L3 Git 提交**。
  - **单次冻结交接与最后 10% 闭环**：签字导出纯文件交接包 `design-handoff/<feature>/`（`spec.md`、`tokens.json`、`screens/*.html`、由独立无 AI 过滤器 `html-to-layers` 生成的 `screens/*.layers.json` 与 `previews/*.png`）。画布内不设 Lint 门禁、不冒充开发侧 `CandidateRef`；目标栈落地后将实页截图贴回 PNG 对比画板，框选生成 `review-diff.md` 收敛最后 10% 偏差。

---

## 6. 核心组件规范（Core Components）

### 6.1 同心几何、按钮分级与零原生控件纪律
- **同心圆角几何**：严格遵循 $R_{outer} = R_{inner} + P$（外圆角 = 内圆角 + 内边距），全站四档同心圆角：`--radius-sm: 4px`（徽章 / `<Kbd>`）、`--radius-md: 6px`（按钮 / 列表项 / 菜单项）、`--radius-lg: 8px`（卡片 / 浮层 / 弹窗）、`--radius-composer: 16px`（统一对话框外壳，与内部 `size-8` 圆形主钮 + `8px` Footer 内边距严格同心）。
- **按钮高度与三级操作权重**：常规 `30px`，紧凑工具栏 `26px`，Composer 圆形主钮 `size-8`（`32px`）。所有动作区明确区分三级视觉权重：
  - **主操作（`variant="ink"`）**：`--ink-bg` / `--ink-fg` 高对比单色（采纳方案、验收通过、允许本次、发送 `↑`）；
  - **次操作（`variant="outline"` / `ghost`）**：`1px --border-hairline` + `--bg-hover` 柔和反馈（本会话允许、查看 Diff、进入对话）；
  - **危险 / 拒绝（`variant="danger"`）**：印泥暗红文字与淡红边/底（拒绝审批、回滚文档、软归档/删除确认）。
- **零原生表单控件纪律**：全仓严禁原生 `<select>`；所有下拉选择统一使用 `apps/desktop/src/components/ui/select.tsx`（基于 `@base-ui/react` 的 L3 浮层，键盘完备、主题一致），离散多选一统一使用 `segmented-control.tsx`（凹槽 `--border-recessed` 底轨 + `MotionMenuHighlight` 弹簧滑动背板）。
- **Provider 视觉识别（`ProviderGlyph`）**：在 `components/ui/provider-glyph.tsx` 为 `Codex`、`Claude`、`Pi`、`Antigravity` 与 `Generic` 提供定制几何微图标映射，全面取代全站清一色 `<Terminal />`。

### 6.2 统一对话框（Unified Composer）与三栏模型浮层
统一对话工作台在 `对话` 与 `画布` 布局下**复用同一套 Composer 实例**，遵循“L2 仪器外壳 + 透明底栏 + L3 强交互浮层”：
- **极简外壳与悬浮磨砂**：`16px` 圆角（`rounded-composer`）、`1px --border-hairline` + 顶部 `1px --border-specular` 微光边，采用克制半透明磨砂底色（`bg-surface/85 backdrop-blur-md backdrop-saturate-[1.12]`），配贴地 `--shadow-composer`。已有会话态以 `absolute inset-x-0 bottom-0 z-20` 悬浮于消息流之上（消息流底部预留充足留白）；聚焦时仅做外层 `--border-strong` 过渡，编辑器内部显式 `outline-none focus:outline-none focus-visible:outline-none`。双层内边距（Body `px-4 pt-3.5 sm:pt-4 pb-2` + Footer `px-2 pb-2`），默认 2 行起步高度，支持点击空白区自动落光标与空输入框方向键翻阅本会话发送历史。
  - **顶部胶囊区（按需出现）**：展示已附加文件、文档双链、`@Node` 画布选区或 `@Component` 组件胶囊。
  - **框内底栏左侧**：保留附件回形针 `📎`（透明无框，hover 浮现 `--bg-hover`）；在支持预设与 Crew 的主线程（F2-B 候选中，尚未接入实页）紧右侧并列团队图标按钮（`Users`，同尺寸 `size-8 rounded-full`），点击打开视口水平垂直居中、随内容自适应高度并限高内滚的统一预设/Crew 轻量选择弹窗（预设行单主动作 + 更多菜单）；确认选择后右侧与窄屏仅保留组合名、已选人数与成员名称作纯只读展示（零模型/徽章/交互、空时不占位，不在右侧或顶栏放置选择器或重复入口）。
  - **框内底栏右侧**：透明 `ComposerControl` 触发器，模型选择器呈 `[ProviderGlyph] [模型名 text-primary] [推理档位 text-secondary]` 纯文本形态；最右为 6 态圆形主钮（`size-8 rounded-full`，空闲有内容时为 `bg-ink` 发送 `↑`，运行中切为停止 `■` 或加载态，通过 Tooltip 与 `⌘/Ctrl` 实时预览动作；不做语音输入图标）。
  - **输入框下方单行透明上下文条（`ComposerContextStrip`）**：无外框单行透明条（零原生 `<select>`），左侧提供 **项目切换 Menu** 与 **工作目录 / Worktree 切换 Menu**（2 行紧凑排版展示分支/槽位与路径及只读或失效态，按项目独立记忆 `lastWorktreeByProject`），右侧提供 **运行权限 Popover**（5 档策略：`只读` / `每次询问` / `自动编辑` / `自动` / `完全访问`，只读槽位自动锁定为 `只读`）。
  - **连续物理落位（Draft → Docked Morph）**：新建空态通过 `LiveWorkspaceBrief` 垂直居中定位，发出首条消息时保持同一 `UnifiedComposer` 实例平滑停靠底部，问候区柔和淡退，无布局硬跳。
- **三栏模型、推理与选项浮层（L3 Floating Surface）**：点击模型选择器向上弹出，支持 `Cmd/Ctrl + Shift + E` 循环切换推理强度：
  - **定位与告警避让契约**：浮层定位必须避让顶部权限/槽位告警条（或将异常告警统一收归于 Composer 顶内边而非悬浮拦截），严禁拦腰截断左上角告警条；
  - **统一内部精致度**：中栏搜索框聚焦采用柔和 `--border-strong` 边框（严禁刺眼亮白聚焦外框）；左栏按 Provider 实例渲染对应 `ProviderGlyph`（可扩展 `★ 常用` 分组）；右栏按 `optionDescriptors` 动态渲染推理强度与服务档位，选中胶囊与列内边距对齐，底部 `运行中发送` 偏好保持单行极简分段开关；按 `instanceId:model` 记忆每模型选项，运行中切换于下一回合生效。
- **触发符实时补全浮层（`↑ / ↓` 选择、`Enter` 确认、`Esc` 关闭）**：`@` 代码文件、`$` 技能（`Repo Skill` / `Global Skill`）、`/` 快捷命令（`/model`、`/side`、`/compact`、`/clear`、`/goal`）、`[[` DDD 领域知识文档。

### 6.3 阻塞级审批卡、决策卡与验收证据卡（30 秒拍板协议）

[成员协作：场景、组件与签字范围](README.md#成员协作)
- **阻塞级审批卡（Approval Card · 高危闸门）**：
  - **视觉锚点**：L2 Instrument 卡片（`1px --border-hairline` + 顶部 `--border-specular`），标题行或左侧置**朱砂铜（`--accent-signal`）或古铜赭石（`--accent-amber`）脉冲锚点**，清晰列出操作类型、目标资源与影响范围，与普通对话工具卡形成明确一眼区分。
  - **托管成员例外**：按[原请求允许的操作](../apps/server/src/runtime/attempt-events.ts)展示，不提供会话级或永久授权；父 Agent 不得代批。
  - **三级操作权重与快捷键**：底部动作区强制分层，禁止三颗等权灰钮并排——**主操作**「`允许本次`」（`variant="ink"` + `<Kbd>Y</Kbd>`）、**次操作**「`本会话允许`」（`variant="outline"` + `<Kbd>A</Kbd>`，按策略需要附「`始终允许`」）、**拒绝/中断**「`拒绝`」（`variant="danger"` + `<Kbd>N</Kbd>`）。
- **结构化决策卡（Decision Card）**：
  - **视觉特征**：`1px --border-hairline` + `--bg-elevated` / `--bg-surface` + 顶部 `--border-specular` + 标题前朱砂铜（`--accent-signal`）状态锚点（**严禁使用粗重的 `3px` 彩色左边框**）。
  - **固定三段结构**：
    1. **Header**：朱砂铜锚点 + `text-heading` / `text-page-title` 决策标题 + 等宽来源元信息（`项目 · wt-1 · 分支 · Provider`）；
    2. **Body**：**并排双列方案对比**（如 `方案 A` vs `方案 B`，分别明确改动范围、收益与代价，告别拥挤灰胶囊堆砌）；
    3. **Footer**：次级入口（`进入对话 →`）+ 高对比主钮（`采用方案 A`，`variant="ink"`）。确认后自动折叠为单行审计摘要。
- **结构化验收证据卡（Evidence Card）**：
  - **视觉特征**：`1px --border-hairline` + 顶部 `--border-specular` + 铜绿（`--accent-sage`）或琥珀核验状态点，明确区分 `工具已检查` 与 `已验收`。
  - **紧凑证据矩阵**：以整齐微胶囊矩阵并列呈现单测统计（如 `14/14 单测通过`）、`Design Lint: 0 violations`（未检查、失败或过期不得显示为零）、`pnpm ui:inspect` 截图数、可折叠业务规则 Diff（如 `refund.md +3 -1`）与等宽弱色 `CandidateRef`（如 `wt-1 @ uncommitted`）。
  - **操作区**：并列「`查看 Diff`」（联动右侧 Surface）、「`回滚文档`」（`variant="danger"`，防止规则污染）与高对比主钮「`验收通过`」（`variant="ink"`）。

### 6.4 7 处实拍硬伤重构契约（D1–D7 清零基线）

以下 7 条契约直接对应基线审计识别的实拍缺陷，是 Storybook 人工签字与 `pnpm ui:verify`（`1440×900` & `400×900` 双主题双语）验收的硬门禁：

| 编号 | 缺陷现象 | 强制重构契约（验收判据） |
| --- | --- | --- |
| **D1** | 窄屏工作台抽屉无遮罩、高度截断且首焦自动弹 Tooltip 挡住导航 | `< 768px` 抽屉强制全高 `inset-y-0` + `--overlay` 遮罩 + `inert` 锁定背景；自动聚焦首个控件时**严禁自动触发 Tooltip**（§4.2、§7） |
| **D2** | 窄屏设置页顶部末项被裁切 | 设置容器不足 640px 时导航自动换行，末项无需横滚即可访问（§4.4） |
| **D3** | 阻塞级审批卡与普通灰卡无异、三钮权重等同 | 朱砂铜/琥珀脉冲锚点 + 三级权重分层（`ink` 允许本次 `Y` / `outline` 本会话允许 `A` / `danger` 拒绝 `N`）（§6.3） |
| **D4** | 模型三栏浮层拦腰遮挡告警、搜索框刺眼亮白框、全站清一色 `<Terminal />` | 浮层定位避让告警（或告警收归 Composer 顶内边）；搜索框聚焦统一 `--border-strong`；右栏胶囊对齐；接入 `ProviderGlyph`（§6.1、§6.2） |
| **D5** | 设置页残留原生 `<select>`、二选一拼装感、竞品主题名 `Orca Dark / T3 Light` | 全仓零原生 `<select>`，切换 Base UI `Select` 与 `SegmentedControl`；重置图标退让；主题文案统一 `Loom Obsidian` / `Loom Vellum`（§2.1、§4.4、§6.1） |
| **D6** | 浅色侧栏发虚投影与卡片分裂、顶栏整行灰字横条、消息流复制图标重复 | 侧栏废除浅色 drop-shadow，统一背景阶跃 + 1px 细线/2px 信号线；顶栏去整行禁用说明条；助手底栏与代码块复制操作去重（§4.1、§4.2、§5.3） |
| **D7** | Diff 面板窄宽双栏挤压裁切、空态/PM 视觉贫血 | Diff `< 560px` 收敛文件树为抽屉/紧凑选择器 + 长行末尾柔和渐隐横向滚动；空态升级 `LiveWorkspaceBrief`；PM 决策/证据卡采用双列对比与 Display/Heading 层级（§4.3、§5.1、§5.3） |

### 6.5 桌面端组件开发与样式归属

桌面端依赖方向为 `components/workbench → features/* → api/`。不同 feature 互不引用，由工作台组合；`components/ui` 不读取业务数据或工作台状态。`pnpm run check:conventions` 的 C11 强制检查这些边界。

新增界面时，先在[基础组件目录](../apps/desktop/src/components/ui/)查找已有控件。按改动应该影响的范围选择落点：

| 影响范围 | 维护位置 | 示例 |
| --- | --- | --- |
| 单个业务页面 | `features/<领域>/` | 页面决定状态文案、状态到色调的映射，以及提示条与相邻卡片的间距。 |
| 工作台公共区域 | [工作台组件](../apps/desktop/src/components/workbench/) | 顶栏、侧栏抽屉、设置壳与右侧 Surface 布局由外壳维护，业务内容由对应功能提供。 |
| 同类控件的所有实例 | [基础组件](../apps/desktop/src/components/ui/) | 维护圆角、镜面/凹槽边和内边距（含 `Button`、`Select`、`SegmentedControl`、`ProviderGlyph`、`Card`、`Tooltip`、`MotionMenuHighlight`）。用 CVA 声明 `variant`、`tone`、`size` 等实际变体与默认值。 |
| 两套主题中的语义颜色与字阶 | [设计 Token 契约](#9-设计-token-契约) | 先复用已有语义类。新增颜色、材质或字阶时，在契约中补齐深浅主题值与 `themeInline` 映射，运行 `pnpm tokens:sync`。 |
| 整个应用的基础样式 | [生产与评审共享的基础样式](../apps/desktop/src/styles/workbench.css) | 统一维护字体加载、基础焦点轮廓、镜面/凹槽实用类与 L1/L2 动效门禁。 |

固定样式直接写入 `className`，有限的组件变体用 CVA 定义。需要组合条件类或合并调用方传入的 `className` 时，统一使用共享的 [`cn()`](../apps/desktop/src/lib/cn.ts)，由它调用 `clsx` 和 `tailwind-merge`。组件允许调用方覆盖默认样式时，将调用方的 `className` 放在最后，例如 [Button](../apps/desktop/src/components/ui/button.tsx) 使用 `cn(styles({ variant, size }), className)`。

[Button](../apps/desktop/src/components/ui/button.tsx) 仅用于单行操作按钮；多行卡片或双行列表项使用原生 `<button type="button">` 或独立子组件，禁止写 `[&_svg]:size-auto` 对抗默认图标尺寸（`check:conventions` C13 强制拦截）。同一元数据行避免并排两个同类线框图标；轻量内联卡片（如未发送草稿卡）优先以低饱和底色差区分层级，默认态避免硬描边与发虚投影。工作台复合组件超过约 250–300 行时，按职责拆出同目录子组件，不向过载文件堆叠新分支。

以 [Banner](../apps/desktop/src/components/ui/banner.tsx) 为例，`tone` 决定文字、背景与边框颜色，`role` 决定辅助技术如何感知消息。普通说明沿用默认的 `role="note"`；[对话工作台](../apps/desktop/src/components/workbench/managed-conversation.tsx)在操作失败时显式传入 `tone="amber"` 和 `role="alert"`。

检查改动时，从实际页面或 Storybook 触发受影响的状态，在 **Loom Obsidian** 与 **Loom Vellum** 双主题及宽/窄屏下核对图标实际像素尺寸、文字、背景、边框、默认/hover/active 三态以及多条数据堆叠效果；涉及交互的控件同时检查键盘操作与焦点，状态提示应有可读文案。未实际查看画面时，须在交付说明中显式标注「未做视觉核对」。

---

## 7. 交互、焦点与快捷键

- **焦点环与键盘可达**：每个键盘控件显示贴合热区的焦点环，与相邻背景至少 `3:1`；默认统一采用克制的 `outline: 1.5px solid var(--text-secondary); outline-offset: 1px`（见共享基础样式 `workbench.css`），杜绝大面积刺眼亮白或亮蓝外框。当前焦点节点卸载时，把焦点移回触发器；触发器已消失则移至稳定的列表或导航入口。
- **Tooltip 触发纪律（严禁首焦误弹）**：抽屉、弹窗或浮层打开并自动将焦点落于首个交互控件时，**严禁自动弹出 Tooltip** 遮挡相邻导航或搜索区；Tooltip 仅响应真实 `pointer` hover 或显式键盘导航（`:focus-visible` 经用户按键触发），且按 `Esc` 立即关闭。
- **可访问性与热区**：仅图标操作必须提供可区分的可访问名称；操作热区至少 `24×24 CSS px` 且不遮挡相邻操作；每个主视图保留唯一 `<h1>`（活跃会话可使用 `sr-only`），后续标题层级不跳级，消息正文 Markdown `#` 标题须降级映射。
- **跳过链接与窄屏可用**：有消息输入框时，首个 Tab 提供「跳至消息输入框」，激活后聚焦输入框；`320×640` 及 `400×900` 下工具栏换行或横向平滑滚动，提交入口始终可用。仅实际必填项设置 `required` 并显示必填说明；错误反馈关联对应输入且不泄露密文。
- **高频快捷键**：
  - `Cmd/Ctrl + N`：新建对话（侧栏按钮 `Shift+点击` 沿用当前项目）。
  - `Cmd/Ctrl + B`：折叠/展开左侧上下文面板（窄屏切换全高抽屉）。
  - `Cmd/Ctrl + \`：折叠/展开右侧 Surface 面板。
  - `Cmd/Ctrl + Shift + E`：循环切换当前模型的推理强度。
  - `Cmd/Ctrl + K`：全局命令面板 / 跳转文档与 Thread（规划中）。
  - `Cmd/Ctrl + J`：折叠/展开底部终端抽屉（规划中）。
  - `Y / A / N`：阻塞级审批卡快捷键（`Y` 允许本次 / `A` 本会话允许 / `N` 拒绝）。
  - `1–9`：结构化问答卡片中快速勾选第 1–9 个选项。
  - `B / D / K / T / S`：在右侧 Surface 启动器下，单键瞬切对应工具面（规划中）。
  - `Space` / `I`：画布布局下按住 `Space` 临时进入画布态平移缩放，`I` 键切换交互态。
  - `Esc`：关闭浮层/抽屉/Tooltip、取消画布选区、清空或退出搜索。
- **刷新与重连体验**：页面刷新后直接渲染 Host 快照，连接断开时在顶栏/底栏显示紧凑重连提示，绝不清空输入框草稿。

### 上下文、确认与恢复

- **异常反馈按 2/8 取舍**：首屏在受影响的操作旁说明影响，只露出一个当前可行的主动作；同一原因只提示一次，诊断与其他选项收进详情。未受影响的内容仍可阅读。没有可行操作时如实说明；上次发送未确认时，主动作是核对原请求。

- 切换工作台沿用当前对话，不重启正在执行的任务。切回设计对话时恢复绑定的设计工作区画板、版本与视口；目标不存在时提示重新选择。
- 同一设计工作区画板同时只允许一个写入者与单个活跃改稿回合。版本变化后拒绝旧 `baseRevision` 写入并提示重新批注；保存失败保留编辑内容，不导出未确认的交接包。
- 范围未决时禁用确认并说明原因。版本变化后展示差异，由用户重新确认。权限提示列出操作、资源和范围；设计签字导出 `design-handoff/<feature>/` 属于设计输入冻结，不授权自动写入生产代码。
- 关闭工具面或切换视图不停止执行。线程空闲时才可收尾；排队中或运行中先停止，待核对时先完成核对。停止操作只影响当前运行；失败后展示已有成果，从检查点恢复，不重复已完成的副作用。
- 工具断开时提供重连或替换入口；同步冲突不得静默覆盖。记忆候选经用户确认后才进入检索，保留来源、作用域和确认状态。
- 独立设计画布的沙盒边界、三态交互、单次冻结交接包与回嵌规范，见[设计编辑器边界](../docs/architecture/03-workbench-and-tools.md#设计编辑器边界)与[10 UI 设计画布](../docs/architecture/10-ui-design-canvas.md)。

### 动效与微交互规范

全局动效服务于工程生产力：消除布局硬跳、交代层级归属、确认操作反馈并表达异步运行。全部交互收敛在 `100–200ms`，桌面端无弹跳过冲（`bounce = 0`），绝不阻塞连续输入；可打断交互统一使用 CSS `transition` 或无过冲弹簧（`motion/react`），`@keyframes` 仅用于单次事件提示与循环运行态。

- **物理 Token**：
  - 时长：`--motion-instant: 100ms`（hover/按压/边框微反馈）、`--motion-fast: 150ms`（浮层进出/交叉淡入/箭头旋转/宽度微调）、`--motion-normal: 200ms`（面板折叠/高度展开/流式新块入场）。
  - 缓动：`--ease-out: cubic-bezier(0.2, 0, 0, 1)`（交互与空间减速）、`--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1)`（仅用于往返循环呼吸）。
  - 阴影：`--shadow-popover` 映射 `--popover-shadow`，浮层统一消费 `popoverSurfaceClass` 或 `shadow-popover`；`--shadow-composer` 映射 `--composer-shadow`。
- **控件三档分级（注意力预算）**：
  - **Tier 0 · 静默区（0ms）**：正文阅读、代码块、滚动条、拖拽分割条期间、切主题瞬间、历史消息加载。
  - **Tier 1 · 高频微反馈（~80% · 100ms Effects 零位移）**：顶栏按钮、图标轨、侧栏线程行/项目头、菜单项与普通操作按钮。通过 `Button` 或 `motion-interactive` / `motion-press` / `motion-crossfade` 继承，严禁位移或弹跳。
  - **Tier 2 · 结构与层级变化（~15% · 150–200ms 零过冲）**：浮层、弹窗、Tooltip、折叠区（`CollapsiblePanel` 使用 Base UI 实测高度，过渡中裁剪、稳定展开后恢复可见溢出，关闭即禁止后代交互和聚焦）、队列/附件托盘（`AnimatedHeight`）与右侧 Surface 宽度过渡。
  - **Tier 3 · 核心主焦点与生命体征（~5%）**：Composer 主按钮（`AnimatedWidth` + 图标切换 `motion-pop`）、流式新块（`motion-enter`）、完成勾选/撤回条（`motion-pop`）、运行态扫光/呼吸点（`motion-shimmer` / `motion-pulse` + `anchorToDocumentClock`）。同屏同时最多 1 处主动入场或关键帧反馈。
- **4 个 Workloom 签名微交互（在零过冲预算内落地）**：
  1. **Composer 连续物理落位（Draft → Docked Morph）**：居中 `LiveWorkspaceBrief` 发送首条消息时，同一 `UnifiedComposer` 实例平滑落回底部悬浮磨砂槽，问候区柔和淡退，无布局硬跳；
  2. **全工作台弹簧光流（`MotionMenuHighlight`）**：侧栏线程选中、设置导航、模型三栏选择器、`SegmentedControl` 与 `⌘K` 命令面板共享 `stiffness: 520, damping: 38, mass: 0.8` 零过冲滑动背板；
  3. **精密游标大纲轨（`ProgressiveOutlineRail`）**：大纲刻度线悬停展开回合微标题气泡，点击带阻尼平滑定位，当前阅读回合以朱砂铜（`--accent-signal`）微亮标识；
  4. **运行时间线「织机节拍」**：执行中呈现极克制的微光脉冲轨，回合结束后自动折叠为紧凑成果摘要胶囊（耗时 + `+N -M` 变更条 + 一键打开 Diff）。
- **3 秒判定法**：新增界面或交互时依次核对——(1) 控件归属哪个 Tier；(2) 能否直接复用 `components/ui/` 原语或 L2 CSS Trait（`motion-*`），不在业务层散写 `transition-all`、`duration-[...]`、`ease-[...]` 或自定义 `@keyframes`；(3) 在四道抑制闸门下均保持零闪烁、零粘滞、零重播与柔和降级。
- **四道全局抑制闸门**：(1) `prefers-reduced-motion: reduce` 清除位移/缩放与循环扫光，降级为柔和透明过渡或瞬间切换；(2) 切主题前挂载 `html.no-transitions` 并在强制 reflow 后下一帧移除，消除主题切换色值闪烁；(3) 拖拽分割条或窗口 `resize` 防抖窗口期挂载 `[data-resizing="true"]`，禁用尺寸过渡杜绝粘滞；(4) 切线程首 2 帧（双 `requestAnimationFrame`）挂载 `[data-motion-suppressed="true"]`，防止历史对话与折叠面板重播入场动效。

---

## 8. 视觉禁区（Anti-Patterns / Non-Goals）

- **禁止“AI 味”与“盒子套盒子”**：严禁蓝紫渐变背景、霓虹发光外阴影（Glow）、无意义动效粒子、过度毛玻璃、卡片内再套粗边框卡片、粗重 `3px` 彩色左边框以及高饱和彩色胶囊堆砌。
- **禁止原生表单破绽与竞品命名**：严禁在桌面端保留原生 `<select>`，严禁在界面与文档中继续出现已退役的竞品主题名（`Orca Dark` / `T3 Light`）。
- **禁止浅色发虚投影与首焦 Tooltip 穿帮**：严禁在浅色侧栏使用发虚的 `drop-shadow` 区分选中态；严禁抽屉/弹窗自动聚焦时误弹 Tooltip 遮挡界面。
- **禁止暴露实现原理文案**：严禁在界面中出现面向架构师的说明性表格、底层实现细节或括号操作引导语。
- **禁止多套组件库混用**：所有基础交互原语统一走 `@base-ui/react`，禁止在 React 壳内混入 Ant Design / MUI 等重型组件库。
- **禁止视觉状态造假与画布越权**：终端流不得伪装成正式成果卡片；画布版本不得冒充开发侧 `CandidateRef`，禁止在画布内恢复已废止的 AST 生产源码直写或框架探针；锚点失效的评论必须显式标记「锚点失效」，禁止悄悄漂移到相邻节点。

---

## 9. 设计 Token 契约

在此修改变量，再运行 `pnpm tokens:sync` 生成桌面样式（`apps/desktop/src/styles/tokens.css`）。`pnpm tokens:check` 检查生成文件是否一致；`pnpm run check:conventions` 校验 C14 线性 sRGB `>= 4.5:1` 对比度与 C15–C19 静态护栏。映射每层缩进两个空格；CSS 值用 JSON 双引号字符串，清单用单行字符串数组，别名写为 `var(--变量名)`。

```yaml design-tokens
version: 1
themes:
  dark:
    --bg-canvas: "#121110"
    --bg-surface: "#171615"
    --workspace-reflection: "#FFF8E9"
    --workspace-reading: "var(--bg-canvas)"
    --workspace-shadow: "var(--border-recessed)"
    --bg-elevated: "#1E1D1B"
    --bg-subtle: "#1E1D1B"
    --bg-hover: "#272623"
    --bg-active: "rgba(244, 240, 232, 0.08)"
    --bg-draft: "rgba(204, 147, 79, 0.075)"
    --bg-draft-hover: "rgba(204, 147, 79, 0.115)"
    --bg-draft-active: "rgba(204, 147, 79, 0.15)"
    --border-draft: "transparent"
    --border-draft-active: "rgba(204, 147, 79, 0.30)"
    --border-hairline: "#282724"
    --border-strong: "#3B3935"
    --border-specular: "rgba(255, 250, 242, 0.085)"
    --border-recessed: "rgba(0, 0, 0, 0.42)"
    --tree-guide: "rgba(244, 240, 232, 0.09)"
    --text-primary: "#F0EDE7"
    --text-secondary: "#ACA79F"
    --text-muted: "#96918A"
    --accent-signal: "#EA7450"
    --accent-signal-soft: "rgba(234, 116, 80, 0.12)"
    --accent-sage: "#67B88E"
    --accent-sage-soft: "rgba(103, 184, 142, 0.12)"
    --accent-amber: "#CC934F"
    --accent-amber-soft: "rgba(204, 147, 79, 0.12)"
    --accent-danger: "#E67C82"
    --accent-danger-soft: "rgba(230, 124, 130, 0.12)"
    --accent-stale: "#A998DE"
    --accent-stale-soft: "rgba(169, 152, 222, 0.12)"
    --accent-blue: "#7BA3EB"
    --accent-blue-soft: "rgba(123, 163, 235, 0.12)"
    --ink-bg: "#F0EDE7"
    --ink-fg: "#121110"
    --ink-hover: "#FAF8F4"
    --kbd-bg: "rgba(244, 240, 232, 0.055)"
    --dot-grid: "rgba(244, 240, 232, 0.05)"
    --overlay: "rgba(9, 8, 7, 0.56)"
    --popover-shadow: "0 14px 36px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.36)"
    --composer-shadow: "0 8px 24px rgba(0, 0, 0, 0.34), 0 1px 2px rgba(0, 0, 0, 0.42)"
    --scrollbar-thumb: "#3B3935"
    --scrollbar-track: "transparent"
  light:
    --bg-canvas: "#F4F1EA"
    --bg-surface: "#FCFBF8"
    --workspace-reflection: "#FFFFFF"
    --workspace-reading: "#FFFFFFED"
    --workspace-shadow: "rgba(80, 75, 67, 0.14)"
    --bg-elevated: "#EFECE4"
    --bg-subtle: "#EFECE4"
    --bg-hover: "#E7E3D9"
    --bg-active: "rgba(28, 25, 21, 0.065)"
    --bg-draft: "#F8F2E6"
    --bg-draft-hover: "#F2E9D8"
    --bg-draft-active: "#ECE0C9"
    --border-draft: "transparent"
    --border-draft-active: "rgba(133, 70, 16, 0.26)"
    --border-hairline: "#E2DDD2"
    --border-strong: "#CBC4B6"
    --border-specular: "rgba(255, 255, 255, 0.78)"
    --border-recessed: "rgba(28, 25, 21, 0.09)"
    --tree-guide: "rgba(28, 25, 21, 0.11)"
    --text-primary: "#1C1A17"
    --text-secondary: "#504B43"
    --text-muted: "#615C53"
    --accent-signal: "#A63B1E"
    --accent-signal-soft: "rgba(166, 59, 30, 0.10)"
    --accent-sage: "#216141"
    --accent-sage-soft: "rgba(33, 97, 65, 0.10)"
    --accent-amber: "#854610"
    --accent-amber-soft: "rgba(133, 70, 16, 0.10)"
    --accent-danger: "#A32934"
    --accent-danger-soft: "rgba(163, 41, 52, 0.10)"
    --accent-stale: "#594894"
    --accent-stale-soft: "rgba(89, 72, 148, 0.10)"
    --accent-blue: "#285596"
    --accent-blue-soft: "rgba(40, 85, 150, 0.10)"
    --ink-bg: "#1C1A17"
    --ink-fg: "#FCFBF8"
    --ink-hover: "#2E2A25"
    --kbd-bg: "rgba(28, 25, 21, 0.05)"
    --dot-grid: "rgba(28, 25, 21, 0.065)"
    --overlay: "rgba(28, 25, 21, 0.32)"
    --popover-shadow: "0 12px 30px rgba(28, 25, 21, 0.12), 0 2px 6px rgba(28, 25, 21, 0.06)"
    --composer-shadow: "0 2px 10px rgba(28, 25, 21, 0.06), 0 1px 2px rgba(28, 25, 21, 0.04)"
    --scrollbar-thumb: "#CBC4B6"
    --scrollbar-track: "transparent"
themeInline:
  --color-canvas: "var(--bg-canvas)"
  --color-surface: "var(--bg-surface)"
  --color-workspace-reflection: "var(--workspace-reflection)"
  --color-workspace-reading: "var(--workspace-reading)"
  --color-workspace-shadow: "var(--workspace-shadow)"
  --color-elevated: "var(--bg-elevated)"
  --color-subtle: "var(--bg-subtle)"
  --color-hover: "var(--bg-hover)"
  --color-active: "var(--bg-active)"
  --color-draft: "var(--bg-draft)"
  --color-draft-hover: "var(--bg-draft-hover)"
  --color-draft-active: "var(--bg-draft-active)"
  --color-draft-border: "var(--border-draft)"
  --color-draft-border-active: "var(--border-draft-active)"
  --color-hairline: "var(--border-hairline)"
  --color-strong: "var(--border-strong)"
  --color-specular: "var(--border-specular)"
  --color-recessed: "var(--border-recessed)"
  --color-tree-guide: "var(--tree-guide)"
  --color-primary: "var(--text-primary)"
  --color-secondary: "var(--text-secondary)"
  --color-muted: "var(--text-muted)"
  --color-signal: "var(--accent-signal)"
  --color-signal-soft: "var(--accent-signal-soft)"
  --color-sage: "var(--accent-sage)"
  --color-sage-soft: "var(--accent-sage-soft)"
  --color-amber: "var(--accent-amber)"
  --color-amber-soft: "var(--accent-amber-soft)"
  --color-danger: "var(--accent-danger)"
  --color-danger-soft: "var(--accent-danger-soft)"
  --color-stale: "var(--accent-stale)"
  --color-stale-soft: "var(--accent-stale-soft)"
  --color-blue: "var(--accent-blue)"
  --color-blue-soft: "var(--accent-blue-soft)"
  --color-ink: "var(--ink-bg)"
  --color-ink-fg: "var(--ink-fg)"
  --color-ink-hover: "var(--ink-hover)"
  --color-kbd-bg: "var(--kbd-bg)"
  --color-dot-grid: "var(--dot-grid)"
  --color-overlay: "var(--overlay)"
  --color-scrollbar-thumb: "var(--scrollbar-thumb)"
  --color-scrollbar-track: "var(--scrollbar-track)"
  --shadow-popover: "var(--popover-shadow)"
  --shadow-composer: "var(--composer-shadow)"
  --motion-instant: "100ms"
  --motion-fast: "150ms"
  --motion-normal: "200ms"
  --ease-out: "cubic-bezier(0.2, 0, 0, 1)"
  --ease-in-out: "cubic-bezier(0.4, 0, 0.2, 1)"
  --font-sans: "\"Inter Variable\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
  --font-mono: "\"JetBrains Mono Variable\", ui-monospace, monospace"
  --radius-sm: "4px"
  --radius-md: "6px"
  --radius-lg: "8px"
  --radius-composer: "16px"
  --text-display: "24px"
  --text-display--line-height: "30px"
  --text-display--font-weight: "600"
  --text-heading: "18px"
  --text-heading--line-height: "26px"
  --text-heading--font-weight: "600"
  --text-page-title: "15px"
  --text-page-title--line-height: "22px"
  --text-page-title--font-weight: "600"
  --text-section: "13px"
  --text-section--line-height: "20px"
  --text-section--font-weight: "600"
  --text-body: "13.5px"
  --text-body--line-height: "22px"
  --text-body--font-weight: "400"
  --text-ui: "13px"
  --text-ui--line-height: "18px"
  --text-ui--font-weight: "500"
  --text-meta: "12px"
  --text-meta--line-height: "16px"
  --text-meta--font-weight: "400"
  --text-micro: "11px"
  --text-micro--line-height: "14px"
  --text-micro--font-weight: "500"
guards:
  forbiddenTailwindPalettes: ["slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "green", "blue", "indigo", "purple", "pink"]
  forbiddenUtilities: ["bg-gradient-", "bg-linear-", "shadow-md", "shadow-lg", "shadow-xl", "shadow-2xl", "transition-all"]
```
