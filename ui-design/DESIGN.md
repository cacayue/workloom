# Workloom Design System (`DESIGN.md`)

> 适用范围：Workloom Web / Desktop 客户端（桌面级工程工作台：统一对话工作台、项目与待办、领域知识库、Pull requests）。
> 技术实现基准：Tailwind CSS + Base UI + Lucide Icons + CVA (`class-variance-authority`) + `tailwind-merge`。

工作台画面在 [Storybook 离线评审包](README.md)中审阅。以 `Workbench`、`Features` 中的生产组件 Story 对照现行实现，以下目标交互中尚未上线的部分在 `Design-Only` 单独评审。

---

## 1. 设计原则

1. **Agent 生产，人类决策**：界面不是给人类手工填表、拖拽看板或画图用的，而是为了让人在 30 秒内看懂上下文、拍板决策、批注偏差并完成验收。
2. **工作台而非网页后台**：采用 IDE / 终端级的**顶栏上下文面包屑 + 分屏（Split）+ 辅助面板（Surface）**空间组合（文档、Diff、预览等辅助对象的多标签归入右侧 Surface 或独立知识库空间），融合 Orca 的哑光暗色工程感与 T3 Code 的纸感浅色秩序，拒绝传统 SaaS 的全屏切页与“盒子套盒子（Boxitis）”。
3. **状态诚实（State Honesty）**：
   - 严格区分「工具执行成功」与「业务验收通过」。
   - 严格区分「已提交（HEAD）」与「未提交修改（Uncommitted）」。
   - 外部写入超时或中断时，如实展示「结果未知 / 已中断」，绝不伪装成成功或静默重试。
4. **零解释性废话（Clean Product Copy）**：界面只呈现真实业务数据与工程状态，**严禁**将底层实现原理或引导文案漏进 UI（如“SQLite 虚拟节点映射明细”、“零物理目录侵入”、“(点击卡片直达正文)”等）。
5. **键盘优先与统一焦点**：所有弹层、菜单、Tab、列表导航统一基于 Base UI 原语，保证完整的键盘可达性与克制一致的焦点态。

---

## 2. 色彩系统（Color Tokens）

支持双主题一键无闪烁切换：默认 **Orca 温润哑光石墨暗色（Dark-first）**，可选 **T3 Code 编辑部纸感浅色（Light）**。持久化键为 `localStorage['workloom-theme']`（合法值 `'dark' | 'light'`，缺省或非法值一律回落 `'dark'`，由 `index.html` 首屏内联脚本同步设置 `data-theme` 与 `<meta name="color-scheme">`）。

深浅主题的三档文字与强调色在 canvas、surface、subtle 上均须达到 4.5:1；徽章先将同色 soft 背景按 sRGB 合成，再线性化计算，不以四舍五入值判定。

颜色、字体、字号和圆角的数值以文末 `yaml design-tokens` 块为唯一机器真值。

### 2.1 中性色（Surface & Border）
| Token | 用途 |
| --- | --- |
| `--bg-canvas` | 最底层应用背景、侧边栏、顶栏、底栏 |
| `--bg-surface` | 主工作区、对话区、右侧 Surface、卡片底色 |
| `--bg-elevated` / `--bg-subtle` | 输入框、浮层菜单、代码块、折叠区与次级表面 |
| `--bg-active` | 选中项背景 |
| `--tree-guide` | 树形层级引导线 |
| `--bg-hover` | 列表项悬停、次级按钮悬停 |
| `--border-hairline` | 面板分割线、卡片默认 `1px` 极细边框 |
| `--border-strong` | 拖拽分割条、输入框聚焦态边框 |

### 2.2 文本色与主操作色（Text & Action）
| Token | 用途 |
| --- | --- |
| `--text-primary` | 正文、标题、核心数据 |
| `--text-secondary` | 次要说明、时间戳、辅助标签 |
| `--text-muted` | 占位符、禁用态、物理路径前缀 |
| `--ink-bg` | **高对比单色主按钮背景**（采纳方案、验收通过、发送 `↑`；Tailwind 语义色 `bg-ink` 仅用于背景） |
| `--ink-hover` | 主按钮悬停 |
| `--ink-fg` | 主按钮文字/图标色（`text-ink-fg`） |

### 2.3 低饱和矿物状态色（Semantic & Status）
弃用刺眼的高饱和纯色块，统一使用克制的低饱和矿物色，仅用于状态圆点、文字与极淡背景（`10%–12%`）：

`--accent-{sage,amber,danger,stale,blue}-soft` 分别提供五种状态色的淡背景。

| 语义 | 适用场景 |
| --- | --- |
| **Verified / Running（鼠尾草绿）** · `--accent-sage` | 运行中呼吸点、单测通过、验收通过证据 |
| **Decision / Pending（古铜赭石）** · `--accent-amber` | **待我决策状态点**、未提交修改、待授权、索引未同步 |
| **Danger / Rollback（暗红）** · `--accent-danger` | 回滚文档、断链告警、文件写入冲突、危险删除确认 |
| **Unknown / Stale（淡兰紫）** · `--accent-stale` | 外部写入结果未知（待对账）、历史 Commit 只读视图 |
| **Inspector Focus（克制蓝）** · `--accent-blue` | 仅用于 UI/UX DOM Inspector 选区框与极少数键盘焦点提示 |

### 2.4 辅助与 Tailwind v4 映射 Token
`apps/desktop/src/styles/tokens.css` 还包含草稿卡柔和层级变量（`--bg-draft`、`--bg-draft-hover`、`--bg-draft-active`、`--border-draft`、`--border-draft-active`）、弹窗遮罩（`--overlay`）以及 `--kbd-bg`、`--dot-grid`、`--popover-shadow`、`--composer-shadow`、`--scrollbar-thumb`、`--scrollbar-track`，并通过 `@theme inline` 暴露 Tailwind 语义类（`bg-canvas`/`bg-surface`/`bg-elevated`/`bg-hover`/`bg-active`/`bg-draft*`、`border-hairline`/`border-strong`/`border-draft*`、`text-primary`/`text-secondary`/`text-muted`、`bg-ink`/`text-ink-fg`、五组矿物色与 `-soft`、`--shadow-popover` / `--shadow-composer` → `shadow-popover` / `shadow-composer`，以及 `--radius-composer` → `rounded-composer`）。

---

## 3. 排版与字体（Typography）

- **无衬线字体（UI 与正文）**：`--font-sans`（通过 `@fontsource-variable/inter` 离线打包）
- **等宽字体（工程数据强制使用）**：`--font-mono`（通过 `@fontsource-variable/jetbrains-mono` 离线打包）
  - **强制等宽场景**：文件路径、Git 分支/Checkout/Commit、Run ID、Provider 名称、终端输出、代码 Diff、时间戳与统计数字（启用 `tabular-nums`）。

| 层级 | 用途 |
| --- | --- |
| `text-page-title` | 领域概览标题、目标大标题 |
| `text-section` | 卡片标题、面板小节标题 |
| `text-body` | 对话正文、Markdown 渲染正文 |
| `text-ui` | 按钮、Tab、导航条目、表单标签 |
| `text-meta` | 路径、状态徽章、反链摘要、工具单行时间轴 |
| `text-micro` | 快捷键提示、计数角标、底栏遥测数据 |

---

## 4. 全局工作台骨架（Workbench Shell）

基准栅格为 **4px**。所有视图共享同一工作台壳与 `ThreadStore`，切换对话保留各自输入草稿与滚动位置。

### 4.1 顶栏（Top Bar，高 `40px`，`border-b`）
- **当前上下文**：展示项目徽标、项目名 / 线程标题。通用对话显示「无项目 / 线程标题」，长标题单行截断，悬停可读全文。
- **会话生命周期与视图控制**：对话态右侧提供「`收尾会话 / 取消收尾`」按钮（存在运行中或待核对阻塞时禁用，并在顶栏下方展示轻量状态说明条；已收尾会话同样于顶栏下方提示「该会话已收尾，发送新消息将自动恢复活跃」）；支持画布的线程可于顶栏承接 `[ 对话 | 画布 ]` 布局切换，不另叠一层独立上下文栏。
- **布局控制**：侧栏折叠时左侧显示展开入口（`⌘B`），右侧保留 Surface 开关（`⌘\`，终端上线后按需并列 `⌘J`）。对话不设标签；文档、Diff、预览等辅助对象的多标签归入右侧 Surface 或独立知识库空间。

### 4.2 左侧导航（双层结构：`44px` 常驻全局图标轨 + `228px` 可折叠上下文面板）
- **`44px` 常驻全局图标轨（`bg-canvas`，`border-r`）**：不受 `⌘B` 折叠影响，确保随时一键切换一级空间：
  - **顶部品牌徽标**：点击返回最近活跃对话。
  - **上半区（4 个一级空间图标，未上线空间按里程碑隐藏）**：`对话与执行`（有运行中线程时右上角带鼠尾草绿呼吸点）、`项目与待办`（待处理数 > 0 时带极简琥珀数字角标）、`领域知识库`、`Pull requests`。
  - **下半区（系统控件）**：`Provider 诊断`（带 Host / Provider 健康状态点，点击打开右侧运行概览）、`Usage`（额度遥测上线后展示，打开 Cost / Tokens / Limits 弹窗）、`主题切换`（Orca Dark / T3 Light）、`设置`（设置弹窗）。
- **`228px` 可折叠上下文面板（`bg-surface`，`border-r`，受 `⌘B` 控制；`< 768px` 窄屏转为抽屉并锁定背景 `inert`，`Esc` 关闭并还焦）**：按当前激活空间动态切换两套内容，消除双侧边栏嵌套：
  - **模式 1（对话 / 待办 / PR 空间 — 对齐 T3 Code）**：
    - **顶行（高 `40px`）**：侧栏折叠开关、Workloom 品牌名与历史后退 / 前进。
    - **操作行（高 `40px`）**：搜索、筛选与分组菜单（`按项目分组 / 按时间平铺` + `全部活跃对话 / 仅显示运行中`）、顶部「添加项目」入口（双模式弹窗：接入已有目录 / 新建本地目录含 `git init`）与新建对话（普通点击新建通用对话，`Shift+点击` 沿用当前项目）。
    - **草稿与置顶**：未发送草稿卡采用低饱和琥珀底色（`--bg-draft`，无硬描边）置顶，其下按最近钉选顺序展示跨项目工作集。置顶行带项目徽标、项目名与 Pin 图标，遵守搜索与运行态筛选，不在主列表重复。
    - **主列表**：默认按项目分组（全部 `active` 已登记项目常驻展示，含 0 线程空项目；置顶顺序与折叠态本地持久化），可切换为按时间平铺。折叠组聚合状态点按 `待处理 > 未读失败 > 未读完成 > 执行中` 优先级提示；悬停或聚焦组头可在该项目新建对话，项目右键提供新建对话、复制路径、置顶与「项目设置」弹窗（改名、置顶、只读 Worktree 槽位列表与软归档/恢复）。2 行紧凑线程行采用浮起选中态与非活跃行视觉退让（Recede），右侧按五级优先级呈现状态（待处理 > 运行中/排队中，非活跃运行行标题带离屏暂停且遵守 `prefers-reduced-motion` 的流光扫掠 > 未读失败 > 未读完成，支持 `lastVisitedAt` 水位线回拨标为未读 > 空闲相对时间）；线程右键菜单提供同分支新建、置顶、收尾、重命名弹窗、标为未读、按项目筛选、复制子菜单（标题/ID/分支/路径）与软归档。全侧栏仅挂载单一共享悬停详情卡，配合鼠标 `150ms` 悬停 / `0ms` 按下意图预取（12 槽 LRU）。
    - **已收尾抽屉与底栏撤回条**：固定在底部，默认折叠（不再另设 `Working` 抽屉）。收尾成功同步解除钉选；取消收尾后回到普通列表。侧栏底栏空闲区嵌入无遮挡、无高度跳动的可撤回提示条（Undo），支持收尾（`unsettle`）与软归档（`restore`）一键撤回。
  - **模式 2（领域知识库空间）**：直接挂载知识库目录（`项目知识 | 全局经验库`、FTS5 检索、`领域树 | 文件目录`、三级 DDD 树与底部 `断链` 诊断条），消灭知识库双侧边栏。

### 4.3 右侧统一工具面（Surface，默认宽 `400px`，支持 `320px–680px` 拖拽及收起，`border-l`）
- 当前基线直接呈现 **「运行概览 / Provider 详情」**（Host 状态、Provider 列表与单实例诊断详情，详情返回时准确恢复原触发卡焦点）。
- 随工具面能力扩展，在 `对话` 布局未打开具体工具时呈现 **「Open a surface」快捷键启动器**，支持单键瞬切：
  - `B` **UI/UX 预览**：原型 / 画廊 / 实页切换与组件感知 Inspector。
  - `D` **代码与规则 Diff**：审查变更与单文件回滚。
  - `K` **关联知识**：随当前 Thread 联动的单篇文档与反链，右上角提供 `↗ 在知识库中打开` 直达全局视图。
  - `T` **终端**：绑定当前 Worktree 的受控终端。
  - `S` **子 Agent / 旁路分屏**：将并发运行的子 Worker 线程并排钉在右侧监控。

### 4.4 底部终端抽屉（Bottom Terminal Drawer）
- **底部终端抽屉**：通过 `⌘J` 或顶栏按钮在主工作区下方拉起/收起，不遮挡左侧栏；未展开时中间与右侧工作区直达窗口底部边缘。

---

## 5. 核心视图布局规范

### 5.1 项目与待办（Agent-First · 左右 Master-Action 分栏）
彻底砍掉传统看板（Kanban）与三级敏捷术语（Epic / Story / Sprint），严禁上下堆叠挤压首屏；切入本视图时**自动折叠左侧 `228px` 对话列表面板**（仅保留 `44px` 图标轨，切回对话/知识库时自动恢复，期间仍可通过 `⌘B` 手动展开）：
- **左主区（约 60% 宽，独立滚动）— 目标清单**：
  - **顶栏项目切换**：`目标清单` 标题左侧提供 `[ 📁 66Cafe ▾ ]` 项目下拉（与知识库、Composer 共享 `activeProject` 与按项目独立记忆的 `lastWorktreeByProject`），切换后联动更新目标清单、进度统计与活跃 Worktree 槽位条。
  - **活跃 Worktree 槽位条**：位于顶栏下方，以横向胶囊条展示当前项目所有非只读活跃分支（`全部 (N)` + 各 Worktree 胶囊，含状态圆点、等宽 `id · branch` 与截断的 Feature 简要说明，悬停展示完整摘要）。点击胶囊双向过滤左侧目标清单与右侧「待我处理」卡片，再次点击或点 `全部` 恢复全量。
  - 严格两层结构：**`大目标（绑定项目与 DDD 领域 + 自动汇总进度条） → 推进项`**。
  - 推进项仅保留极简状态：`未开始（派发 Agent）`、`Agent 运行中`、`待决策 / 待验收`、`已验收`。处于 `运行中`、`待决策`、`待验收` 的推进项显式标注等宽 Worktree 微徽标（如 `wt-1`，悬停展示分支与 Feature 说明）；点击 `处理决策 / 去验收` 平滑定位并高亮右侧对应卡片。
  - **派发 Agent 锚定浮层**：点击未开始推进项的 `派发 Agent` 弹出极简浮层，支持「**新建独立 Worktree**（默认推荐，预填分支名与可编辑的一句话 Feature 说明）」或「**复用已有 Worktree**（2 行排版列出当前项目非只读分支，默认选中该项目上次使用的 Worktree）」。确认派发后按统一 Thread 结构创建并打开新对话，同步更新槽位条与级联记忆。
- **右固定栏（`380px–420px`，独立滚动）— 待我处理**：
  - 顶部提供 `当前项目 | 跨项目` 范围切换与 `全部 | 待决策 | 待验收` 状态过滤，并行多项目时不漏看其他项目阻塞卡。
  - 聚合跨 Thread 的**待决策卡片**与**待验收卡片**，元信息行统一标注完整来源（如 `66Cafe · wt-1 · fix/partial-refund · codex`）；全部清空后收敛为单行安静状态。

### 5.2 领域知识库（复用 `228px` 左侧上下文面板 · 严格三级 DDD 树）
- **目录与检索（直接复用左侧 `228px` 上下文面板，主视图不再出现双侧边栏嵌套）**：顶部 `项目知识 | 全局经验库` 切换；处于 `项目知识` 模式时，下方紧贴一行紧凑的 **`[ 📁 66Cafe ▾ ] [ ⎇ wt-1 ▾ ]`** 级联上下文选择器（与 PM 页、Composer 共享 `activeProject` 与 `lastWorktreeByProject`，Worktree 下拉采用 2 行排版展示分支名与 Feature 简要说明）。其下为 FTS5 实时检索 + `领域树 | 文件目录` 视图切换 + 底部极简维护诊断（如 `断链 (1)`）。
  - **分支状态联动**：未提交圆点（`dirty`）仅在对应开发分支展示；切至 `main (只读)` 时隐藏未提交圆点，并在中栏顶栏标明 `只读 HEAD` 态。
  - **严格三级缩进 DDD 树（带垂直引导线与逐级折叠）**：
    - **Level 1（业务领域）**：按当前项目动态加载领域树；点击领域行本身直接打开领域概览页，**严禁**在子节点中混入“领域概览”项。
    - **Level 2（逻辑分组）**：`业务规则`、`接口合约`、`交互规范`、`排障经验` / `架构文档`。
    - **Level 3（具体文档）**：挂在分组下，行尾仅用微弱圆点标记当前开发分支的未提交变更。
- **中栏（宽屏阅读区）**：
  - **选中领域 → 编辑部风格领域概览页**：领域标题 + 领域编码 + 当前 checkout/只读标识 + 一句话职责 + 单行紧凑元信息（聚合根 / 上游 / 下游）+ 按分类列出的文档清单（右侧等宽字体顺带标注物理 Git 路径）。
  - **选中文档 → 正文区**：顶栏展示领域面包屑、路径与当前分支/只读态，支持 `预览 | 源码 | Diff` 切换 + `以此文档发起对话` 按钮（携带上下文新建对话）。
- **右栏（关系与溯源）**：出链、反链与关联 Thread / Issue（均可点击直达）。

### 5.3 统一对话工作台（Unified Thread Workbench）
彻底消除「普通对话 / 研发流程 / UI/UX」三个互斥执行视图，所有对话共享同一 `ThreadStore`、消息流与输入草稿：
- **上下文与视图切换**：常规对话上下文直接收敛在 `40px` 顶栏面包屑（`项目名 / 线程标题` 或 `无项目 / 线程标题`），不另叠 `36px` 二级上下文条；需要画布时于顶栏切换 `[ 对话 | 画布 ]`，原地切入「上方 58% 画布 + 下方 42% 原对话」分屏，**切换时不丢聊天记录与草稿**；`对话` 布局下可通过顶栏 `⌘\` 展开右侧 Surface。
- **对话流、运行时间线与交互卡片**：
  - 居中最大可读宽度 `760px`。用户消息采用右对齐轻量气泡（`bg-subtle`、`rounded-xl`、`max-w-[80%]`）；空态草稿呈现项目感知问候语、项目绑定快捷切换与 3 条起始推荐语。
  - **统一中文耗时与折叠过程组**：每轮运行头展示状态点、中文阶段/结果与实时/总耗时（如 `已完成 · 耗时 48 秒`）及可折叠 `运行详情 >`（Run/Attempt ID、Provider、分支与路径）；按轻量元数据顺序交错渲染思考与工具调用，连续多步过程自动合并为可折叠「`查看 N 步过程 >`」（运行中默认展开，完成后默认折叠）。
  - **Turn 级配置热切与交接提示**：相邻回合变更模型、推理强度或服务档位时，于时间线插入最小差量分割线（如 `推理强度：中 → 高`）；切换 Provider 实例时于输入框上方提示 `Context handoff · A → B`。
  - **内联运行时请求与恢复卡片**：支持操作审批（允许本次 / 本会话允许 / 始终允许 / 拒绝 / 取消）、结构化问答（支持 `1–9` 快捷选择、多选与自定义输入）以及派发待核对（Reconciliation）卡片与人工解除确认弹窗。
  - **可折叠「采用上下文」与研发流卡片（M2–M3）**：绑定项目的 Thread 在首条 Agent 回复处挂载可折叠元信息行（如 `采用上下文: 2 规则 · 1 Skill · 2 检查 >`）；决策卡、验收证据卡与阶段边界下一步动作按钮按需内联呈现并与「项目与待办」双向同步。
- **画布布局（Canvas Split）**：
  - **减负后的画布顶栏（仅保留 5 组核心工程控件）**：`[ 组件库 ]`（展开/收起左侧 `200px` Storybook 抽屉）、三源切换 `[ 原型 | 画廊 | 实页 ]`、目标文件与合并快照下拉（`RefundModal.tsx` + `[ #r4 ▾ ]`，下拉含历史 Revision 切换与「保存当前快照」）、契约与门禁胶囊（`● DESIGN.md`、`● Lint 1` / `● Lint 0`）、交付按钮 `[ 转入研发 → ]`（`Lint > 0` 时视觉降级置灰，`Lint 0` 时高亮 `btn-ink`）。
  - **画布内对称悬浮条**：画布左上角为业务状态切换 `[ 默认 | 超额拦截 | 提交中 ]`（仅 `原型` 模式显示）；画布右上角承接下沉的 `[ 点选 | 批注 ]` 与 `[ Desktop | Mobile ]` 分段控件。
  - **右侧 `248px` 属性/批注面板**：`点选` 态显示顶部 `@shadcn/lint` 诊断卡与 AST 确定性安全属性微调（文案 + 合法枚举 + 布尔态，不设自由色盘或任意 px 输入），操作按钮统一为 `写入节点属性` / `重置`；`批注` 态切换为 `待处理 / 已解决` 批注列表。
  - **定稿交接**：`@shadcn/lint` 归零（`Lint 0`）后，`转入研发 →` 点亮，下方对话流同步提供「`在当前对话直接实现`」（原地切回 `对话` 布局）与「`携定稿开新线程实现 (wt-1)`」（开启干净上下文线程）两种交接方式。

---

## 6. 核心组件规范（Core Components）

### 6.1 按钮与圆角
- **圆角体系**：徽章/快捷键 `4px` (`rounded`)，按钮/列表项 `6px` (`rounded-md`)，卡片/弹层 `8px` (`rounded-lg`)，统一输入框 Composer `16px` (`rounded-composer` / `rounded-2xl`)。
- **按钮高度**：常规 `30px`，紧凑工具栏 `26px`，发送圆钮 `28px–32px`（Composer 主按钮 `size-8`）。

### 6.2 统一对话框（Unified Composer — 对齐 T3 Code）
统一对话工作台在 `对话` 与 `画布` 布局下**复用同一套 Composer 实例**，遵循“极简外壳 + 透明底栏 + 强交互浮层”：
- **极简外壳与悬浮磨砂**：`16px` 圆角（`rounded-composer`），`1px` 默认边框（`border-hairline`），采用克制的半透明磨砂底色（`bg-surface/80 backdrop-blur-md backdrop-saturate-[1.12]`），已有会话态以 `absolute inset-x-0 bottom-0 z-20` 悬浮于消息流之上（消息流底部预留充足滚动留白），使滚过的对话在卡片背后呈现柔和模糊；亮色采用极轻贴地阴影 `--shadow-composer`（暗色 `none`），聚焦时仅做外层 `--border-strong` 过渡，编辑器内部显式 `outline-none focus:outline-none focus-visible:outline-none`（杜绝内部直角线框及刺眼高亮蓝框）。采用双层内边距（Body `px-4 pt-3.5 sm:pt-4 pb-2` + Footer `px-2 pb-2` 使 `size-8` 圆形按钮与 `16px` 外圆角同心），编辑器默认严格 2 行起步高度（`min-h-[calc(2lh+0.5rem)] max-h-52 -m-1 p-1 text-[14px]/relaxed`），支持点击外壳空白区自动落光标与空输入框方向键翻阅本会话发送历史。
  - **顶部胶囊区（按需出现）**：展示已附加文件、文档双链、`@Node` 选区或 `@Component` 组件胶囊。
  - **框内底栏左侧**：仅保留附件回形针 `📎`（透明无框，hover 出底色）。
  - **框内底栏右侧**：统一使用无边框透明 `ComposerControl` 触发器（默认透明无边框，hover/open 浮现 `bg-hover`/`bg-active`），模型选择器呈 `[Provider 图标] [模型名 text-primary] [灰度推理档位 text-secondary]` 纯文本形态（移除外框与常驻「默认：中途插话 / 排队」按钮，`followUpBehavior` 默认偏好收口至模型浮层底部设置区与系统设置）；最右为 6 态圆形主按钮（`size-8 rounded-full`，空闲有内容时为高对比主色发送 `↑`，运行中切为停止 `■` 或加载态，通过 Tooltip 与 `⌘/Ctrl` 修饰键实时预览表达当前动作；不做语音输入图标）。
  - **输入框下方单行透明上下文条（`ComposerContextStrip`）**：无外框单行透明条（禁止使用原生 `<select>` 与常驻说明段），左侧提供 **项目切换 Menu**（未绑定显示 `📁 选择项目 ▾`，绑定后显示项目名）与选中项目后的 **工作目录 / Worktree 切换 Menu**（`⎇ 项目主目录` 或当前分支，2 行紧凑排版展示分支/槽位与路径及只读或失效态，管理提示下沉为菜单底部轻注脚；按项目独立记忆 `lastWorktreeByProject`），右侧提供 **运行权限 Popover**（对齐 5 档策略：`只读` / `每次询问` / `自动编辑` / `自动` / `完全访问`，只读槽位自动锁定为 `只读`）。异常告警（槽位失效/只读不兼容）仅按需浮现于卡片上方。
  - **新建会话垂直居中（`DraftHeroLayout`）**：新建草稿空态采用 CSS `::before` 弹性垫片将 Composer 定位在视觉中线（矮窗口自动退让收缩），问候标题与项目切换副标题以 `absolute inset-x-0 bottom-full` 锚定在 Composer 正上方，推荐提示胶囊置上下文条下方轻区；多行输入仅向下延展不跳动，发出首条消息转为正式会话时保持同一个 `UnifiedComposer` 连续挂载并平滑落回底部停靠区。
- **三栏模型、推理与选项浮层**（点击模型胶囊向上弹出，支持 `Cmd/Ctrl + Shift + E` 循环切换推理强度）：
  - **左栏**：切换 Provider 实例（M1.4 起可扩展 `★ 常用` 分组）。
  - **中栏**：实时搜索框 + 可用模型列表。
  - **右栏**：按所选模型的 `optionDescriptors` 动态渲染推理强度（如 `Low / Medium / High / Extra High / Max`）与服务档位/布尔开关；按 `instanceId:model` 记忆每模型选项，运行中切换不隐式重启（下一回合生效）。
- **触发符实时补全浮层（M1.4 起，支持 `↑ / ↓` 选择、`Enter` 确认、`ESC` 关闭）**：
  - `@` 代码文件列表（带文件类型图标与相对路径）
  - `$` 技能列表（带 `Repo Skill` / `Global Skill` 标签）
  - `/` 快捷命令（`/model`、`/side`、`/compact`、`/clear`、`/goal` 等）
  - `[[` DDD 领域知识文档列表（带所属领域标记）

### 6.3 结构化决策卡片（Decision Card）
- **视觉特征**：`1px` 极细边框 + `--bg-surface` 背景 + 标题前古铜赭石状态圆点（**严禁使用粗重的 `3px` 彩色左边框**）。
- **固定结构**：
  1. **Header**：状态圆点 + 决策标题 + 所属 Thread / Provider 元信息。
  2. **Body**：结构化方案对比（如 `方案 A` vs `方案 B`，列明改动范围与代价）。
  3. **Footer**：次级入口（`进入对话 →`）+ 高对比单色主操作按钮（`采用方案 A`）。确认后自动折叠为单行审计摘要。

### 6.4 结构化验收证据卡片（Evidence Card）
- **视觉特征**：`1px` 极细边框 + 鼠尾草绿状态圆点，明确区分 `工具已检查` 与 `已验收`。
- **内容**：单测通过统计（如 `14/14 单测通过`）、`Design Lint: 0 violations`（鼠尾草绿）、Playwright 截图数量、可折叠的业务规则变更 Diff 胶囊（如 `refund.md +3 -1`），以及等宽弱色的 `CandidateRef` 候选标识（如 `wt-1 @ uncommitted`）。
- **设计候选**：记录对应 Revision 的 `Design Lint: 0 violations`；未检查、失败或结果过期不得显示为零。静态检查不替代人工验收。
- **操作**：`查看 Diff`（联动右侧 Surface）、`回滚文档`（暗红文字，防止规则污染）与高对比单色主按钮 `验收通过`。

---

### 6.5 桌面端组件开发与样式归属

桌面端依赖方向为 `components/workbench → features/* → api/`。不同 feature 互不引用，由工作台组合；`components/ui` 不读取业务数据或工作台状态。`pnpm run check:conventions` 的 C11 强制检查这些边界。

新增界面时，先在[基础组件目录](../apps/desktop/src/components/ui/)查找已有控件。按改动应该影响的范围选择落点。

| 影响范围 | 维护位置 | 示例 |
| --- | --- | --- |
| 单个业务页面 | `features/<领域>/` | 页面决定状态文案、状态到色调的映射，以及提示条与相邻卡片的间距。 |
| 工作台公共区域 | [工作台组件](../apps/desktop/src/components/workbench/) | 顶栏和详情面板的布局由外壳维护，业务内容由对应功能提供。 |
| 同类控件的所有实例 | [基础组件](../apps/desktop/src/components/ui/) | 在组件内维护圆角、边框和内边距。有多种外观时，用 CVA 声明 `tone`、`size` 等实际需要的变体与默认值。 |
| 两套主题中的语义颜色 | [设计 Token 契约](#9-设计-token-契约) | 先复用已有语义类。新增颜色语义时，在契约中补齐深浅主题值与 `themeInline` 映射，运行 `pnpm tokens:sync`。 |
| 整个应用的基础样式 | [生产与评审共享的基础样式](../apps/desktop/src/styles/workbench.css) | 统一维护字体加载、基础焦点轮廓和共享动画。 |

固定样式直接写入 `className`，有限的组件变体用 CVA 定义。需要组合条件类或合并调用方传入的 `className` 时，统一使用共享的 [`cn()`](../apps/desktop/src/lib/cn.ts)，由它调用 `clsx` 和 `tailwind-merge`。组件允许调用方覆盖默认样式时，将调用方的 `className` 放在最后，例如 [Button](../apps/desktop/src/components/ui/button.tsx) 使用 `cn(styles({ variant, size }), className)`。

[Button](../apps/desktop/src/components/ui/button.tsx) 仅用于单行操作按钮；多行卡片或双行列表项使用原生 `<button type="button">` 或独立子组件，禁止写 `[&_svg]:size-auto` 对抗默认图标尺寸（`check:conventions` C13 强制拦截）。同一元数据行避免并排两个同类线框图标；轻量内联卡片（如未发送草稿卡）优先以低饱和底色差区分层级，默认态避免硬描边与多层内阴影。工作台复合组件超过约 250–300 行时，按职责拆出同目录子组件。

以 [Banner](../apps/desktop/src/components/ui/banner.tsx) 为例，`tone` 决定文字、背景与边框颜色，`role` 决定辅助技术如何感知消息。普通说明沿用默认的 `role="note"`；[Provider 页](../apps/desktop/src/features/providers/providers-view.tsx)在请求失败时显式传入 `tone="danger"` 和 `role="alert"`。新增调用时，由页面提供具体文案与播报语义，由 Banner 维护各色调的样式。

检查改动时，从实际页面触发受影响的状态，在深浅主题下核对图标实际像素尺寸、文字、背景、边框、默认/hover/active 三态以及多条数据堆叠效果；涉及交互的控件同时检查键盘操作与焦点，状态提示应有可读文案。未实际查看画面时，须在交付说明中显式标注「未做视觉核对」。

## 7. 交互、焦点与快捷键

- 每个键盘控件显示一个贴合热区的焦点环，与相邻背景至少 3:1。当前焦点节点卸载时，把焦点移回触发器；触发器已消失则移至稳定的列表或导航入口。
- 优先原生控件；仅图标操作也须提供可区分的名称。操作热区至少 24×24 CSS px，不遮挡相邻操作。
- 每个主视图保留唯一 `<h1>`（活跃会话可使用 `sr-only`），后续标题层级不跳级；消息正文中的 Markdown `#` 标题须降级映射，避免破坏页面标题树。
- 有消息输入框时，首个 Tab 提供「跳至消息输入框」，激活后聚焦 textarea。320×640 下工具栏换行，提交入口仍可用。
- 仅实际必填的输入设置 required，并显示必填说明；错误反馈关联到对应输入，朗读错误时不泄露密文。

- **焦点环（Focus Ring）**：键盘导航统一使用克制的 `outline: 1.5px solid var(--text-secondary); outline-offset: 1px`（见共享基础样式 `workbench.css`，按钮与表单项保持清晰可达，避免大面积刺眼蓝框）。
- **高频快捷键**：
  - `Cmd/Ctrl + N`：新建对话（侧栏按钮 `Shift+点击` 沿用当前项目）。
  - `Cmd/Ctrl + B`：折叠/展开左侧导航栏。
  - `Cmd/Ctrl + \`：折叠/展开右侧 Surface 面板。
  - `Cmd/Ctrl + Shift + E`：循环切换当前模型的推理强度。
  - `Cmd/Ctrl + K`：全局命令面板 / 跳转文档与 Thread（规划中）。
  - `Cmd/Ctrl + J`：折叠/展开底部终端抽屉（规划中）。
  - `1–9`：结构化问答卡片中快速勾选第 1–9 个选项。
  - `B / D / K / T / S`：在右侧 Surface 启动器下，单键瞬切对应工具面（规划中）。
  - `Esc`：关闭浮层/抽屉、取消 DOM Inspector 选区、清空或退出搜索。
- **刷新与重连体验**：页面刷新后直接渲染 Host 快照，连接断开时在底栏/顶栏显示轻量重连提示，绝不清空输入框草稿。

### 上下文、确认与恢复

- 切换工作台沿用当前对话，不重启正在执行的任务。切回设计对话时恢复绑定的文档、版本和视口；目标不存在时提示重新选择。
- 同一设计文档同时只允许一个写入者。冲突时显示当前写入者，允许等待或另建草稿；保存失败保留编辑内容，不交接未保存的版本。
- 范围未决时禁用确认并说明原因。版本变化后展示差异，由用户重新确认。权限提示列出操作、资源和范围；设计确认不授权写入代码。
- 关闭工具面或标签不停止执行。线程空闲时才可收尾；排队中或运行中先停止，待核对时先完成核对。停止操作只影响当前运行；失败后展示已有成果，从检查点恢复，不重复已完成的副作用。
- 工具断开时提供重连或替换入口；同步冲突不得静默覆盖。记忆候选经用户确认后才进入检索，保留来源、作用域和确认状态。
- 原型、组件与实页的预览边界，以及编号批注、候选检查和按 Revision 交付的条件，见[设计编辑器边界](../docs/architecture/03-workbench-and-tools.md#设计编辑器边界)。

### 动效与微交互规范

全局动效服务于工程生产力：消除布局硬跳、交代层级归属、确认操作反馈并表达异步运行。全部交互收敛在 `100–200ms`，桌面端无弹跳过冲（`bounce = 0`），绝不阻塞连续输入；可打断交互统一使用 CSS `transition`，`@keyframes` 仅用于单次事件提示与循环运行态。

- **物理 Token**：
  - 时长：`--motion-instant: 100ms`（hover/按压/边框微反馈）、`--motion-fast: 150ms`（浮层进出/交叉淡入/箭头旋转/宽度微调）、`--motion-normal: 200ms`（面板折叠/高度展开/流式新块入场）。
  - 缓动：`--ease-out: cubic-bezier(0.2, 0, 0, 1)`（交互与空间减速）、`--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1)`（仅用于往返循环呼吸）。
  - 阴影：`--shadow-popover` 映射 `--popover-shadow`，浮层统一消费 `popoverSurfaceClass` 或 `shadow-popover`。
- **控件三档分级（注意力预算）**：
  - **Tier 0 · 静默区（0ms）**：正文阅读、代码块、滚动条、拖拽分割条期间、切主题瞬间、历史消息加载。
  - **Tier 1 · 高频微反馈（~80% · 100ms Effects 零位移）**：顶栏按钮、图标轨、侧栏线程行/项目头、菜单项与普通操作按钮。通过 `Button` 或 `motion-interactive` / `motion-press` / `motion-crossfade` 继承，严禁位移或弹跳。
  - **Tier 2 · 结构与层级变化（~15% · 150–200ms 零过冲）**：浮层、弹窗、Tooltip、折叠区（`CollapsiblePanel` 使用 Base UI 实测高度，过渡中裁剪、稳定展开后恢复可见溢出，关闭即禁止后代交互和聚焦）、队列/附件托盘（`AnimatedHeight`）与右侧 Surface 宽度过渡。
  - **Tier 3 · 核心主焦点与生命体征（~5%）**：Composer 主按钮（`AnimatedWidth` + 图标切换 `motion-pop`）、流式新块（`motion-enter`）、完成勾选/撤回条（`motion-pop`）、运行态扫光/呼吸点（`motion-shimmer` / `motion-pulse` + `anchorToDocumentClock`）。同屏同时最多 1 处主动入场或关键帧反馈。
- **3 秒判定法**：新增界面或交互时依次核对——(1) 控件归属哪个 Tier；(2) 能否直接复用 `components/ui/` 原语或 L2 CSS Trait（`motion-*`），不在业务层散写 `transition-all`、`duration-[...]`、`ease-[...]` 或自定义 `@keyframes`；(3) 在四道抑制闸门下均保持零闪烁、零粘滞、零重播与柔和降级。
- **四道全局抑制闸门**：(1) `prefers-reduced-motion: reduce` 清除位移/缩放与循环扫光，降级为柔和透明过渡或瞬间切换；(2) 切主题前挂载 `html.no-transitions` 并在强制 reflow 后下一帧移除，消除主题切换色值闪烁；(3) 拖拽分割条或窗口 `resize` 防抖窗口期挂载 `[data-resizing="true"]`，禁用尺寸过渡杜绝粘滞；(4) 切线程首 2 帧（双 `requestAnimationFrame`）挂载 `[data-motion-suppressed="true"]`，防止历史对话与折叠面板重播入场动效。

---

## 8. 视觉禁区（Anti-Patterns / Non-Goals）

- **禁止“AI 味”与“盒子套盒子”**：严禁蓝紫渐变背景、霓虹发光外阴影（Glow）、无意义动效粒子、过度毛玻璃、卡片内再套粗边框卡片以及高饱和彩色胶囊堆砌。
- **禁止暴露实现原理文案**：严禁在界面中出现面向架构师的说明性表格或括号操作引导语。
- **禁止多套组件库混用**：所有基础交互原语统一走 Base UI，禁止在 React 壳内混入 Ant Design / MUI 等重型组件库。
- **禁止视觉状态造假**：终端流不得伪装成正式成果卡片；锚点失效的评论必须显式标记「锚点失效」，禁止悄悄漂移到相邻节点。

## 9. 设计 Token 契约

在此修改变量，再运行 `pnpm tokens:sync` 生成桌面样式。`pnpm tokens:check` 检查生成文件是否一致。映射每层缩进两个空格；CSS 值用 JSON 双引号字符串，清单用单行字符串数组。别名写为 `var(--变量名)`。

```yaml design-tokens
version: 1
themes:
  dark:
    --bg-canvas: "#121214"
    --bg-surface: "#17171A"
    --bg-elevated: "#1E1E22"
    --bg-subtle: "#1E1E22"
    --bg-hover: "#26262B"
    --bg-active: "rgba(255, 255, 255, 0.075)"
    --bg-draft: "rgba(200, 138, 75, 0.07)"
    --bg-draft-hover: "rgba(200, 138, 75, 0.11)"
    --bg-draft-active: "rgba(200, 138, 75, 0.14)"
    --border-draft: "transparent"
    --border-draft-active: "rgba(200, 138, 75, 0.28)"
    --border-hairline: "#26262B"
    --border-strong: "#36363D"
    --tree-guide: "rgba(255, 255, 255, 0.085)"
    --text-primary: "#ECECEF"
    --text-secondary: "#9E9EA8"
    --text-muted: "#9696A1"
    --accent-sage: "#65B68B"
    --accent-sage-soft: "rgba(101, 182, 139, 0.12)"
    --accent-amber: "#C88A4B"
    --accent-amber-soft: "rgba(200, 138, 75, 0.12)"
    --accent-danger: "#E18080"
    --accent-danger-soft: "rgba(225, 128, 128, 0.12)"
    --accent-stale: "#A493DC"
    --accent-stale-soft: "rgba(164, 147, 220, 0.12)"
    --accent-blue: "#79A0EA"
    --accent-blue-soft: "rgba(121, 160, 234, 0.12)"
    --ink-bg: "#ECECEF"
    --ink-fg: "#121214"
    --ink-hover: "#FFFFFF"
    --kbd-bg: "rgba(255, 255, 255, 0.05)"
    --dot-grid: "rgba(255, 255, 255, 0.045)"
    --overlay: "rgba(0, 0, 0, 0.45)"
    --popover-shadow: "0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.32)"
    --composer-shadow: "none"
    --scrollbar-thumb: "#36363D"
    --scrollbar-track: "transparent"
  light:
    --bg-canvas: "#F8F8F7"
    --bg-surface: "#FFFFFF"
    --bg-elevated: "#F3F3F2"
    --bg-subtle: "#F3F3F2"
    --bg-hover: "#EAEAE8"
    --bg-active: "rgba(24, 24, 27, 0.06)"
    --bg-draft: "#FAF7F2"
    --bg-draft-hover: "#F5F0E6"
    --bg-draft-active: "#F2EBD9"
    --border-draft: "transparent"
    --border-draft-active: "rgba(180, 105, 30, 0.22)"
    --border-hairline: "#E6E6E3"
    --border-strong: "#D4D4D0"
    --tree-guide: "rgba(24, 24, 27, 0.10)"
    --text-primary: "#18181B"
    --text-secondary: "#52525B"
    --text-muted: "#64646E"
    --accent-sage: "#276A49"
    --accent-sage-soft: "rgba(39, 106, 73, 0.10)"
    --accent-amber: "#904E16"
    --accent-amber-soft: "rgba(144, 78, 22, 0.10)"
    --accent-danger: "#AC3333"
    --accent-danger-soft: "rgba(172, 51, 51, 0.10)"
    --accent-stale: "#6453A0"
    --accent-stale-soft: "rgba(100, 83, 160, 0.10)"
    --accent-blue: "#305FA8"
    --accent-blue-soft: "rgba(48, 95, 168, 0.10)"
    --ink-bg: "#18181B"
    --ink-fg: "#FFFFFF"
    --ink-hover: "#27272A"
    --kbd-bg: "rgba(24, 24, 27, 0.045)"
    --dot-grid: "rgba(24, 24, 27, 0.055)"
    --overlay: "rgba(24, 24, 27, 0.28)"
    --popover-shadow: "0 10px 28px rgba(24, 24, 27, 0.10), 0 2px 6px rgba(24, 24, 27, 0.06)"
    --composer-shadow: "0 1px 2px rgba(24, 24, 27, 0.05), 0 2px 8px rgba(24, 24, 27, 0.03)"
    --scrollbar-thumb: "#D4D4D0"
    --scrollbar-track: "transparent"
themeInline:
  --color-canvas: "var(--bg-canvas)"
  --color-surface: "var(--bg-surface)"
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
  --color-tree-guide: "var(--tree-guide)"
  --color-primary: "var(--text-primary)"
  --color-secondary: "var(--text-secondary)"
  --color-muted: "var(--text-muted)"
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
