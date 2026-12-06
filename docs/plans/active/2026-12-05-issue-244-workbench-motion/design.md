# M1.4 全局工作台三层微动效原语层 — 详细设计（#244）

## 1. 六条设计原则

结合 Apple HIG（可打断、桌面 `bounce = 0`、Reduce Motion 柔和降级）、Google M3（语义 Token、Spatial/Effects 解耦、合成器优先）与 T3 Code / Orca（零重型运行时、离屏暂停、文档时钟同步）形成 Workloom 动效宪法：

1. **工程生产力优先，零炫技**：动效仅用于消除布局硬跳、交代层级归属、确认操作反馈与表达异步运行。全部收敛在 `100–200ms`，无弹跳过冲（`bounce = 0`），绝不阻塞连续输入。
2. **Spatial 与 Effects 解耦**：颜色/边框/透明度（Effects）走 `100ms` 无过冲过渡；位移/缩放/折叠/宽高（Spatial）走 `150–200ms` 临界减速曲线。
3. **可打断优先（Transition > Keyframes）**：所有可被用户快速反复触发的交互一律采用 CSS `transition`，支持中途平滑折返；`@keyframes` 仅用于单次事件提示与循环运行态。
4. **纯 CSS 优先，极简运行时**：95% 动效走浏览器原生 CSS（`@starting-style`、`grid-template-rows`、Base UI `data-starting-style` / `data-ending-style`、合成器属性 `transform` / `opacity`）；仅动态宽高测量用轻量 `ResizeObserver`，`motion/react` 仅保留给 `layoutId` 共享高亮。
5. **四道抑制闸门，永不误伤**：系统无障碍、切主题瞬间、拖拽/拉伸窗口、切线程首 2 帧四重抑制，外加离屏暂停（`--visible-animation-state`）。
6. **一次装配、业务只组合**：业务组件禁止散写 `duration-*` / `ease-*` / `@keyframes`；新增界面通过复用 `components/ui/` 原语与组合 L2 语义类获得一致手感。

---

## 2. MECE 四层正交架构

```text
L4 业务组合层（components/workbench/* & features/*） ← 只组合，不写新曲线/关键帧
        ↑
L3 基础原语装配层（components/ui/*）                  ← Button / Dialog / Tooltip / popoverSurfaceClass / CollapsiblePanel / Animated*
        ↑
L2 原子动效 Trait 层（MECE 5 大类正交积木）           ← 纯 CSS 工具类 + 2 个薄测量组件 + 时钟同步工具
        ↑
L1 物理 Token + 四道全局抑制闸门                      ← DESIGN.md → tokens.css + workbench.css
```

### 2.1 L1 · 物理 Token 与四道抑制闸门

#### 动效与阴影 Token（写入 `ui-design/DESIGN.md` 并经 `pnpm tokens:sync` 同步至 `tokens.css`）
- **时长（3 档穷尽）**：
  - `--motion-instant: 100ms`（hover、按压、边框/背景微反馈）
  - `--motion-fast: 150ms`（浮层进出、交叉淡入、图标旋转、宽度微调）
  - `--motion-normal: 200ms`（面板折叠、高度展开、流式新块入场）
- **缓动（2 档穷尽）**：
  - `--ease-out: cubic-bezier(0.2, 0, 0, 1)`（所有交互与空间运动）
  - `--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1)`（仅用于往返循环呼吸/扫光）
- **阴影补齐**：将 `--popover-shadow` 映射为 `@theme inline` 的 `--shadow-popover: var(--popover-shadow)`，消除全仓 7 处 `shadow-[var(--popover-shadow)]`。

#### 四道互斥抑制闸门
1. **系统无障碍（`prefers-reduced-motion: reduce`）**：清除位移、缩放与循环扫光动画，入场退化为柔和透明度淡入或瞬间切换（遵循 Apple HIG 柔和降级）。
2. **切主题防闪烁（`html.no-transitions`）**：`ui-store.setTheme` 切换 `data-theme` 前挂载 `.no-transitions`（禁掉全页 `transition`），强制 reflow / 下一帧移除。
3. **拖拽与拉伸窗口抑制（`[data-resizing="true"]`）**：右侧 Surface 拖拽分割条期间、以及 `window` `resize` 防抖窗口期内挂载 `data-resizing="true"`，禁用面板尺寸过渡，杜绝拉伸粘滞。
4. **切线程/路由首 2 帧抑制**：参考 T3 Code `usePanelNavigationSuppression`，切线程后前 2 帧（双 `requestAnimationFrame`）挂抑制标记，避免历史对话与折叠面板重播入场动画。

### 2.2 L2 · 原子动效 Trait（MECE 5 大类）

| 大类 | 变化本质 | 积木名 | 实现机制 |
| --- | --- | --- | --- |
| **1. 交互反馈（Feedback）** | 悬停、聚焦、按压、操作显隐 | `motion-interactive`、`motion-press`、`motion-crossfade` | 纯 CSS `transition-[color,background-color,border-color,opacity]` `100ms`；`motion-safe:active:scale-[0.97]`；纯 `opacity` 交叉淡入 |
| **2. 浮层进出（Overlay）** | 弹层/菜单/弹窗/悬停卡进出场 | `motion-popover`、`motion-backdrop` | 纯 CSS + Base UI `data-starting-style` / `data-ending-style` + `origin-[var(--transform-origin)]` 微缩 `scale-[0.98] opacity-0` `150ms` |
| **3. 几何伸缩（Geometry）** | 折叠区、面板推拉、动态内容增减 | `motion-collapse`、`AnimatedHeight`、`AnimatedWidth` | Base UI 实测高度（`--collapsible-panel-height`），插值期间裁剪，稳定展开后恢复可见溢出；T3 风格 `ResizeObserver` + 原生 CSS `transition-[height]` / `transition-[width]`（`AnimatedHeight` 仅过渡期 `overflow: clip`，静止恢复 `visible`） |
| **4. 内容事件（Presence）** | 流式新消息、完成勾选、撤回条 | `motion-enter`、`motion-pop` | CSS `@starting-style { opacity: 0; translate: 0 4px; }`（受切线程首 2 帧抑制）；单次 `180ms` 轻微弹显关键帧（无过冲） |
| **5. 持续状态（Ambient）** | 运行中扫光、呼吸点、多实例同步 | `motion-shimmer`、`motion-pulse`、`anchorToDocumentClock` | 抽象 `.sidebar-shimmer` 为 `.motion-shimmer`（保留 `--visible-animation-state` 离屏暂停与 `forced-colors` 降级）；`onAnimationStart` 将 Web Animation `startTime = 0` 对齐文档时钟 |

### 2.3 L3 · `components/ui/` 基础原语装配

| 原语 | 改动说明 | 消除的现状缺陷 |
| --- | --- | --- |
| `button.tsx` | 默认内置 `motion-interactive` + `motion-press` | 解决全站按钮与图标轨无 hover/按压过渡 |
| `popover-surface.ts`（新） | 导出统一浮层壳类（`rounded-lg border border-hairline bg-surface text-primary shadow-popover motion-popover`） | 消除 6 处重复复制的浮层外壳与 `shadow-[var(--popover-shadow)]` |
| `dialog.tsx` / `tooltip.tsx` | 接入 `motion-backdrop` + `motion-popover` + `shadow-popover` | 补齐弹窗与提示框进出场过渡 |
| `collapsible-panel.tsx`（新） | 薄封装 Base UI `Collapsible.Panel`，使用 Base UI 实测高度做过渡，关闭即禁止后代交互和聚焦 | 替换全仓 10 处瞬闪折叠区 |
| `motion.tsx` | `AnimatedHeight` 改为 T3 风格纯 CSS + `ResizeObserver`（过渡期 `clip`、静止 `visible`）；新增 40 行 `AnimatedWidth`；导出 `anchorToDocumentClock`；保留 `MotionProvider` 与 `MotionMenuHighlight`；移除无消费者 `MotionChip` | 修复 `overflow-hidden` 裁焦点环 bug；消除 JS/CSS 两套参数割裂 |

---

## 3. 控件三档分级与工作台 5 大区域动效地图

### 3.1 注意力预算与三档分级

- **Tier 0 · 静默区（0ms）**：正文阅读、代码块、滚动条、拖拽分割条期间、切主题瞬间、历史消息加载。
- **Tier 1 · 高频微反馈（~80% 按钮 · 100ms Effects 零位移）**：顶栏按钮、44px 图标轨、侧栏线程行/项目头、菜单项、消息复制/折叠图标、普通次级按钮。仅允许 `motion-interactive` + `motion-press`（悬停显隐按钮用 `motion-crossfade`），**严禁位移/放大/弹跳**。
- **Tier 2 · 结构与层级变化（~15% · 150–200ms Spatial + Effects 零过冲）**：所有浮层/弹窗/Tooltip、折叠区、队列条/附件条、侧栏与右侧 Surface 开关。统一消费 L3 原语。
- **Tier 3 · 核心主焦点与生命体征（~5%）**：6 态主按钮（同线程图标状态切换时使用 `motion-pop`）、流式新块（`motion-enter`）、完成/撤回反馈（`motion-pop`）、运行中状态（`motion-shimmer` / `motion-pulse` + 文档时钟同步）。**同屏同时最多 1 处主动入场/关键帧**。

### 3.2 五大区域落位清单

| 区域 | 接线目标与组合方案 |
| --- | --- |
| **顶栏（40px）** | 全区 Tier 1（通过 `Button` 自动继承） |
| **左侧双栏** | 图标轨与线程行 `motion-interactive`；`sidebar-thread-item.tsx` 快捷按钮迁为 `motion-crossfade`；`sidebar-project-group.tsx` 与已收尾抽屉接入 `CollapsiblePanel` + 箭头旋转过渡；右键菜单/筛选菜单/悬停详情卡接入 `popoverSurfaceClass`；运行态标题用 `motion-shimmer` + `anchorToDocumentClock`；`sidebar-undo-notice.tsx` 接入 `motion-pop` |
| **中间对话流** | `conversation-stream.tsx` 新消息块接入 `motion-enter`（受切线程首 2 帧抑制）；过程组与 `turn-changed-files-card.tsx` 接入 `CollapsiblePanel`；复制成功勾选接入 `motion-pop` |
| **底部 Composer** | `tiptap-composer.tsx` / `attachment-tray.tsx` 复用升级后的 `AnimatedHeight`；触发菜单/模型浮层接入 `popoverSurfaceClass` + `MotionMenuHighlight`；`composer-primary-action.tsx` 保留 `motion-press`，仅同线程图标状态切换时使用 `motion-pop` |
| **右侧 Surface 与全局** | `ui-store.setTheme` 接入 `.no-transitions`；`right-surface.tsx` 与 `workbench-shell.tsx` 接入宽度过渡 + 拖拽/窗口 `resize` 的 `data-resizing="true"` 抑制 |

---

## 4. 长期落地与防腐烂治理（四支柱）

1. **宪法落盘**：上述 Token 写入 `ui-design/DESIGN.md` `yaml design-tokens` 块（`pnpm tokens:sync` 单向生成），三档分级表与 3 秒判定法写入 `DESIGN.md` 正文。
2. **默认正确（Pit of Success）**：后续开发优先使用 L3 原语（`Button`、`Dialog`、`Tooltip`、`popoverSurfaceClass`、`CollapsiblePanel`、`AnimatedHeight`、`AnimatedWidth`），零额外代码即合规。
3. **机械化门禁（`check:conventions` 增量规则）**：
   - 禁止业务层使用 `transition-all`；
   - 禁止业务层在 `components/ui` 之外定义 `@keyframes` 或任意 `duration-[...]` / `ease-[...]`；
   - 禁止散写 `shadow-[var(--popover-shadow)]`（统一消费 `shadow-popover` / `popoverSurfaceClass`）。
4. **4A 固定验收清单**：每次动效变更在 `motion.stories.tsx` 与实页核对 4 项——切深浅主题零闪烁、拉伸面板/窗口零粘滞、切线程无历史动画重播、`prefers-reduced-motion: reduce` 柔和降级。
