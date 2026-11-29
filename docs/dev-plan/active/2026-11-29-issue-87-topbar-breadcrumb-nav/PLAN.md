---
type: dev-plan
issue: 87
related_issues: [87, 88, 89]
milestone: M1.3
track: flow
code_status: implemented
verify_status: verified-l2-and-browser
prs: []
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 桌面工作台顶栏与侧栏多项目体验重构（T3 对齐三切片）
status: active
---

# #87 / #88 / #89 桌面工作台顶栏去多标签与侧边栏多项目体验对齐 T3

所属主单：[Issue #87](https://github.com/cacayue/workloom/issues/87)（Slice 1）· [Issue #88](https://github.com/cacayue/workloom/issues/88)（Slice 2）· [Issue #89](https://github.com/cacayue/workloom/issues/89)（Slice 3）。
当前活动工作树：`refactor/issue-87-topbar-breadcrumb-nav`（`/home/cacayue/.t3/worktrees/MyAgent/refactor-issue-87-topba-e156537d55bd1d37`），基线：`milestone/m1.3`（HEAD `868a92f07b002280d4ba351b5b5c072b1f5b2559`）。
依据：[UI 设计规范](../../../../ui-design/DESIGN.md) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [T3 侧栏状态逻辑参考](../../../../Reference/agent-runtimes/t3code/apps/web/src/components/Sidebar.logic.ts) · [T3 项目折叠头参考](../../../../Reference/agent-runtimes/t3code/apps/web/src/components/sidebar/SidebarProjectFolderHeader.tsx) · [T3 侧栏行组件参考](../../../../Reference/agent-runtimes/t3code/apps/web/src/components/sidebar/SidebarThreadRow.tsx)。

---

## 目标、整体路线与当前授权

**当前授权**：已获建单（`#87` / `#88` / `#89`）、创建 Slice 1 独立 worktree 与落地本三切片总施工计划的授权；生产代码修改、提交、推送与 PR 合入待本计划审定后分阶段授权。全程遵守 **4A 测试编写边界**（不新增、修改或删除任何测试文件，仅运行既有验证入口）。

**总目标**：消除桌面工作台「左侧对话列表」与「顶部多标签栏」的双重展示和关闭心智负担，用 T3 Code 风格的 **「极简面包屑顶栏 + 注意力驱动的侧栏状态/动效 + 顶部置顶工作集」** 组合替代对话多标签。

**三切片（5 项垂直子交付）推进顺序与依赖（每张 Issue 独立分支、独立 PR 合入 `milestone/m1.3`，不混在同一提交）**：

```mermaid
flowchart LR
  T1["T1 · #87<br/>顶栏去标签改面包屑<br/>+ ←/→ 移入侧栏顶行"]
  T2["T2 · #88 子项<br/>线程未读完成态<br/>绿色 ⊙ 完成"]
  T3["T3 · #88 子项<br/>运行中标题退让<br/>+ 流光扫掠动效"]
  T4["T4 · #88 子项<br/>项目折叠状态圆点<br/>+ 悬停原地新建"]
  T5["T5 · #89<br/>线程钉选 Pin<br/>+ 顶部置顶工作集"]

  T1 --> T2
  T1 --> T3
  T1 --> T5
  T2 --> T4
```

| 切片 | Ticket / Issue | 分支规划 | 核心交付 | Blocked by |
| --- | --- | --- | --- | --- |
| **Slice 1** | `T1` · [#87](https://github.com/cacayue/workloom/issues/87) | `refactor/issue-87-topbar-breadcrumb-nav`（已建 worktree） | 顶栏改为 `项目名 / 线程标题` 面包屑；`← / →` 与侧栏折叠移入侧栏顶行；精简 `use-thread-tabs` 与 `workbench-shell`；更新 `DESIGN.md` | None（可立即开工） |
| **Slice 2** | `T2–T4` · [#88](https://github.com/cacayue/workloom/issues/88) | `feat/issue-88-sidebar-status-motion`（待 `#87` 合入后切） | **T2** 未读完成态（绿 `⊙ 完成`）；**T3** 运行中标题退让变灰 + `CircleDashed` + 流光扫掠；**T4** 项目折叠行状态圆点 + 悬停原地新建 + 箭头过渡（内部 `T4` 依赖 `T2`） | `#87` |
| **Slice 3** | `T5` · [#89](https://github.com/cacayue/workloom/issues/89) | `feat/issue-89-sidebar-thread-pinning`（可于 `#87` 后推进） | 前端本地持久化 `pinnedThreadIds`；悬停 `Pin / Unpin` 按钮；草稿下方置顶区跨项目展示且与下方分组严格去重 | `#87`（如需复用 `#88` 悬停动效可顺延至 `#88` 后） |

**全局不包含项**：
- 不修改后端 HTTP/oRPC 协议与 Host SQLite Schema（`lastVisitedAt` 与 `pinnedThreadIds` 首版均在前端 `localStorage` 持久化）。
- 不实现延后提醒（Snooze）、列表拖拽排序、跨设备同步。
- 不新增、修改或删除任何测试文件（默认 4A）。
- 子工作区不修改根目录 `PROGRESS.md` 与 `docs/dev-plan/README.md`。

---

## 阶段一 · Slice 1（[#87](https://github.com/cacayue/workloom/issues/87)）：顶栏去多标签改面包屑 + `← / →` 移入侧栏顶行

### 1.1 行为不变量
1. **输入草稿不丢失**：各草稿与线程未发送输入由 [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts)（`drafts` / `threadInputs`）持久化，移除多 `<Tabs.Panel keepMounted>` 后切换线程不丢失输入。
2. **草稿原地晋升无闪烁**：草稿发送首条消息晋升为正式线程时，继续通过 `promoteTab` + `handoffKey` 维持 `<Conversation>` 的 React `key` 不变。
3. **URL 同步与快捷键不变**：`threadId` 查询参数仍以 `replace: true` 同步；`⌘/Ctrl+B`、`⌘/Ctrl+N`、`⌘/Ctrl+\` 保持可用。
4. **折叠态可达性**：侧边栏折叠时，主顶栏左侧必须露出「展开侧边栏（`PanelLeft`）」按钮。
5. **收尾当前线程平滑衔接**：收尾当前查看的线程时，自动切到下一条未收尾活跃线程；若无活跃线程则切到继承原绑定的空白草稿。
6. **顶栏克制**：面包屑仅展示 `[ProjectBadge] 项目名 / 线程标题`（无项目时展示 `无项目 / 线程标题` 或直接标题），不堆叠分支名、Worktree 或多余状态胶囊。

### 1.2 有序实施步骤

| 步骤 | 改动对象 | 具体改造要点 | 验证命令 | 预期结果 | 回退条件 |
| --- | --- | --- | --- | --- | --- |
| **1.1** | [DESIGN.md](../../../../ui-design/DESIGN.md) | 更新第 4.1 节顶栏规范：明确主顶栏为 T3 式上下文面包屑（`项目名 / 线程标题` + 右侧布局控制），`← / →` 归入侧栏顶行，未来辅助对象多标签收口至右侧 Surface 或独立知识库空间。 | 人工核对 4.1–4.3 节一致性 | 规范与三切片设计完全一致 | 与已拍板决策偏差时按本节重写 |
| **1.2** | [use-thread-tabs.ts](../../../../apps/desktop/src/components/workbench/use-thread-tabs.ts) | 精简为纯导航历史 Hook（保留 `WorkbenchTabId` / `parseTabId` 导出以减小波及）：移除 `ids` 与 `close()`；保留 `activeId`、`history`/`cursor`（`canGoBack` / `canGoForward` / `travel`）、`open`、`replace`、`promoteTab`、`handoffKey`；补 `remove(id)` 清理已丢弃草稿在历史栈中的残留项。 | `pnpm --filter @workloom/desktop run typecheck` | 类型检查通过，无多余标签数组状态 | 若既有测试直接依赖旧 `useThreadTabs` 签名且受 4A 约束不能改测试，则保留最小兼容壳或暂停报告冲突 |
| **1.3** | [workbench-top-bar.tsx](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx) · [thread-sidebar.tsx](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx) | ① `WorkbenchTopBar` 移除 `@base-ui/react/tabs`、`Tabs.List`/`Tabs.Tab`、`×` 与 `+`；左侧仅在 `!sidebarOpen` 时渲染展开侧栏按钮；中间渲染 `[ProjectBadge] 项目名 / 线程标题`（单行截断 + `title` 悬停完整文案）；右侧保留 `RightSurface` 开关（`⌘\`）。<br>② `ThreadSidebar` 顶部增加 `h-10` 顶行（对齐主顶栏底边线）：`PanelLeft` 折叠侧栏 + 品牌标识 + `ArrowLeft` / `ArrowRight` 历史前进后退；下方保留搜索框 + 筛选分组菜单 + `SquarePen` 新建对话。 | `pnpm --filter @workloom/desktop run typecheck` | 顶栏无多标签，侧栏顶行具备折叠与 `← / →` 导航，与顶栏 `h-10` 对齐 | 顶行高度与 `WorkbenchTopBar` 错位时统一用 `h-10 border-b border-hairline` 对齐 |
| **1.4** | [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) | 移除 `<Tabs.Root>` 与多 `<Tabs.Panel keepMounted>`，改为仅渲染当前 `activeId` 的 `<Conversation key={tabs.handoffKey(activeId)} ... />`；删除 `canCloseTab` / `handleCloseTab`；更新 `handleSettle` 与 `discard` 为平滑切到下一活跃线程或空白草稿；更新 `IconRail` 返回对话时的回焦目标。 | `pnpm run check:fast`；合入前 `pnpm run check && pnpm test` | L1/L2 检查全绿，明暗双主题验证通过 | 出现 4A 测试冲突立即暂停汇报，不私自改测试 |

### 1.3 Slice 1 验收口径
- 顶栏仅展示 `项目名 / 线程标题` 与右侧 Surface 开关（侧栏折叠时左侧出现展开按钮），无标签栏、`×` 与 `+`。
- 侧栏顶行 `← / →` 可跨项目准确前进/后退，丢弃草稿后不会回退到失效项。
- 草稿发首条消息原地晋升无闪烁；收尾当前线程平滑切换；双主题顶栏与侧栏顶行水平对齐。

---

## 阶段二 · Slice 2（[#88](https://github.com/cacayue/workloom/issues/88)）：侧边栏状态系统、项目活跃圆点、悬停新建与微动效

> 本阶段在 Slice 1 合入 `milestone/m1.3` 后，通过 `pnpm delivery start --issue 88 --slug sidebar-status-motion` 开新 worktree 实施。

### 2.1 状态分层与视觉规则（对齐 T3 注意力模型）

| 优先级 | 状态 | 触发条件 | 行内标题 | 行右侧展示 | 项目折叠圆点 |
| --- | --- | --- | --- | --- | --- |
| 1 | **待核对（attention）** | `thread.block?.kind === "needsReconciliation"` | 深色不退让 | 琥珀 `StatusDot` + `待核对` | `bg-amber` |
| 2 | **未读完成（unread）** | `!thread.block && thread.settledAt === null` 且 `updatedAt > lastVisitedAt`（且非当前激活线程） | 深色高亮 | 绿色 `CircleCheck` + `完成` | `bg-sage` |
| 3 | **运行中 / 排队中（working）** | `thread.block?.kind === "threadBusy"` | **退让变灰（`text-secondary`）+ 运行中叠加流光扫掠** | 蓝色旋转 `CircleDashed` + `运行中`（排队中为弱化色 + `排队中`） | `bg-blue` |
| 4 | **已读空闲（ready）** | 其余活跃线程 | 默认深色 | 紧凑相对时间（`刚刚`、`6 小时`） | 无圆点 |

- **项目折叠圆点规则**：仅在项目分组**折叠且有隐藏线程**时显示单颗 `size-1.5` 圆点，按 `待核对(琥珀) > 未读完成(绿) > 运行中(蓝)` 取最紧急态，同时保留 `sr-only` 状态朗读文案。
- **未读完成记录**：在 [ui-store.ts](../../../../apps/desktop/src/stores/ui-store.ts) 增加本地持久化的 `threadLastVisitedAt: Record<string, string>`（`localStorage` key：`workloom:thread-visited:v1`）。进入或停留某线程时写入当前时间戳（或 `thread.updatedAt`），点击即可消除绿色 `完成` 标记；首次初始化时将已加载线程默认视为已读，避免老线程大面积误报“未读完成”。
- **标题流光扫掠动效**：参考 T3 `ActivityShimmerOverlay` 与 `live-activity-focus`，在 [globals.css](../../../../apps/desktop/src/styles/globals.css) 新增轻量 CSS 工具类（`mask-image` 亮带 + `2.2s steps(30) infinite`）；在 `@media (prefers-reduced-motion: reduce)` 下彻底关闭；结合 `IntersectionObserver` 在元素离开可视区时暂停动画。

### 2.2 有序实施步骤

| 步骤 | 改动对象 | 具体改造要点 | 验证命令 | 预期结果 | 回退条件 |
| --- | --- | --- | --- | --- | --- |
| **2.1** | [ui-store.ts](../../../../apps/desktop/src/stores/ui-store.ts) · [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) | 在 `ui-store` 新增 `threadLastVisitedAt` 与 `markThreadVisited(id, timestamp)`（持久化至 `localStorage`，安全捕获存储异常）；在 `WorkbenchShell` 监听当前激活线程切换与活跃线程 `updatedAt` 变化自动标记已读，并处理首屏基线防误报。 | `pnpm --filter @workloom/desktop run typecheck` | 已读时间戳正确更新与持久化 | 若首屏误标老线程未读，增加 `seeded` 标记按首次列表快照初始化基线 |
| **2.2** | [globals.css](../../../../apps/desktop/src/styles/globals.css) | 新增 `live-activity-focus` / `live-activity-focus-counter` / `live-activity-focus-aligned` 标题流光动效样式与 `@media (prefers-reduced-motion: reduce)` 降级规则；保留原有 `dot-pulse`。 | `pnpm --filter @workloom/desktop run build` | Tailwind CSS v4 编译通过，明暗双主题对比度自然 | 若双主题下亮带对比过强/过弱，调整 mask 不透明度与文字前景色 token |
| **2.3** | [sidebar-items.tsx](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx) | ① 抽出纯函数 `resolveSidebarRowState` / `shouldRecedeTitle` / `resolveFolderDot`（清晰分层，便于后续复用）。<br>② `ThreadRightStatus` 补齐绿色 `CircleCheck` + `完成` 态；运行中图标由 `LoaderCircle` 换为 `CircleDashed`。<br>③ 运行中且非选中行标题退让变灰，并叠加受 `IntersectionObserver` 控制的流光覆盖层。<br>④ 行内悬停操作按钮改为 `transition-opacity` 平滑淡入。 | `pnpm --filter @workloom/desktop run typecheck` | 运行中/未读完成/待核对视觉分层清晰，无布局跳动 | 若流光层在截断省略号处出现重影，确保内外两层使用完全一致的 `truncate` 与字号行高 |
| **2.4** | [thread-sidebar.tsx](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx) | ① 项目折叠行接入 `resolveFolderDot(rows)`，折叠时展示单颗最高优先级圆点 + 数量。<br>② 折叠箭头改为固定 `ChevronDown` + `transition-transform`（折叠时 `-rotate-90`）。<br>③ 项目行悬停/聚焦时，原地隐藏数量（`invisible`）并浮现 `SquarePen`（在该项目下新建对话，调用 `openNew` 指定项目绑定），整行宽度零抖动。 | `pnpm run check:fast`；合入前 `pnpm run check && pnpm test` | L1/L2 检查全绿，双主题动效与项目行悬停替换丝滑 | 若项目行按钮与 `Collapsible.Trigger` 产生 `<button>` 嵌套，采用外层 `div.group.relative` + 绝对定位按钮隔离（与 `ThreadRow` 一致） |

### 2.3 Slice 2 验收口径
- 运行中线程标题呈柔和灰态并带流光扫掠（系统开启「减弱动态效果」时自动静止），运行完成后未点开时展示绿色 `⊙ 完成`，点击进入后自动恢复时间戳。
- 项目折叠行正确呈现最高优先级状态圆点与计数；悬停时原地切换为「在该项目下新建对话」按钮，箭头平滑旋转、无抖动。
- `pnpm run check && pnpm test` 通过，无新增/修改测试文件。

---

## 阶段三 · Slice 3（[#89](https://github.com/cacayue/workloom/issues/89)）：侧边栏线程钉选（Pin）与顶部置顶工作集

> 本阶段在 Slice 2 合入 `milestone/m1.3` 后，通过 `pnpm delivery start --issue 89 --slug sidebar-thread-pinning` 开新 worktree 实施。

### 3.1 数据与交互设计
- **本地持久化**：在 [ui-store.ts](../../../../apps/desktop/src/stores/ui-store.ts) 新增 `pinnedThreadIds: string[]`（`localStorage` key：`workloom:pinned-threads:v1`），提供 `togglePinThread(id)` 与 `unpinThread(id)`；保持插入顺序（新钉选排在顶部或按数组顺序固定）。
- **严格去重分区（侧栏自上而下）**：
  1. **未发送草稿区**（`visibleDrafts`，保持现有暖色草稿卡）；
  2. **置顶工作集区**（`pinnedRows`：仅含活跃、未收尾且在 `pinnedThreadIds` 中的线程，受当前搜索词与「仅显示运行中」筛选约束；跨项目展示，每行带 `ProjectBadge` + `Pin` 徽标 + 标题 + 状态 + 悬停取消钉选/收尾按钮）；
  3. **主列表区**（按项目折叠分组或按时间平铺：严格排除已在置顶区的线程，空分组自动隐藏）；
  4. **底部已收尾抽屉**（`Settled`）。
- **收尾联动**：当已钉选线程被执行「收尾（Settle）」时，在 [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) 的 `handleSettle` 成功回调中同步调用 `unpinThread(id)`，避免取消收尾后意外残留旧钉选状态（或保持列表语义干净）。

### 3.2 有序实施步骤

| 步骤 | 改动对象 | 具体改造要点 | 验证命令 | 预期结果 | 回退条件 |
| --- | --- | --- | --- | --- | --- |
| **3.1** | [ui-store.ts](../../../../apps/desktop/src/stores/ui-store.ts) · [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx) | 在 `ui-store` 新增 `pinnedThreadIds`、`togglePinThread`、`unpinThread` 及 `localStorage` 持久化；在 `handleSettle` 成功时同步 `unpinThread(id)`。 | `pnpm --filter @workloom/desktop run typecheck` | 钉选状态刷新页面不丢失，收尾自动解除钉选 | 存储不可用时优雅降级为内存态 |
| **3.2** | [sidebar-items.tsx](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx) | ① `ThreadRow` 增加 `pinned` / `onTogglePin` 属性：悬停操作区支持 `Pin` / `PinOff` 图标按钮（位于收尾按钮左侧，间距紧凑、语义独立）。<br>② 置顶态卡片/行在项目名或标题前展示弱化 `Pin` 图标，始终展示所属项目徽标（便于跨项目辨识）。 | `pnpm --filter @workloom/desktop run typecheck` | 悬停可一键 Pin / Unpin，无按钮重叠或焦点陷阱 | 若行宽较窄导致双按钮挤压标题，仅在悬停时覆写右侧状态/时间区并增加适当渐变遮罩 |
| **3.3** | [thread-sidebar.tsx](../../../../apps/desktop/src/components/workbench/thread-sidebar.tsx) · [DESIGN.md](../../../../ui-design/DESIGN.md) | ① 在 `visibleDrafts` 下方新增置顶区 `<section aria-label="置顶对话">`，与下方项目分组用 `border-b border-hairline` 分隔；下方 `activeRows` 严格过滤掉已钉选线程。<br>② 同步补充 [DESIGN.md](../../../../ui-design/DESIGN.md) 第 4.2 节对侧栏草稿 + 置顶区 + 项目折叠状态点的最终描述。 | `pnpm run check:fast`；合入前 `pnpm run check && pnpm test` | L1/L2 检查全绿，置顶区与下方分组严格去重 | 搜索命中置顶线程时保持在置顶区展示，不重复出现在项目组 |

### 3.3 Slice 3 验收口径
- 任意活跃线程可通过悬停按钮一键 Pin / Unpin，刷新页面后状态保持。
- 置顶线程跨项目浮置在草稿下方、项目折叠组上方，带项目徽标与 `📌` 标识，且与下方列表严格去重。
- 线程被收尾后自动移出置顶区进入 `已收尾`；`pnpm run check && pnpm test` 通过。

---

## 统一验证与推进纪律

- **4A 边界**：三张切片均只运行既有验证命令（内环 `pnpm run check:fast`，PR 合入前 `pnpm run check && pnpm test`），不新增、修改或删除任何测试文件；若遇到既有测试因旧 API 移除而失败，立即暂停并向用户确认是保留兼容层还是另行授权修改测试。
- **独立合入与归档**：每完成一张切片即独立审查、按授权提交并 PR 合入 `milestone/m1.3`；三张切片全部合入并验收完成后，在主仓 `milestone/m1.3` 统一执行归档与 `pnpm progress:sync`。
- **双主题人工核对**：每张切片合入前均在 **Orca Dark** 与 **T3 Light** 下核对实际画面，与自动化检查结果分别记录。
