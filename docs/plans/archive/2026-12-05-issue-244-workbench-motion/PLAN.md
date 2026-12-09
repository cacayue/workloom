---
type: dev-plan
issue: 244
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [245]
created_at: 2026-12-05
updated_at: 2026-12-06
---

# M1.4 全局工作台三层微动效原语层（#244）

## 目标边界与授权

- **绑定 Issue**：[#244](https://github.com/cacayue/workloom/issues/244)（`M1.4: 对话底座重构与完整交互闭环` · 能力槽 `m1.4-workbench-motion` · 单票一次交付）
- **范围（In Scope）**：
  1. **L1 物理 Token 与四道抑制闸门**：在 `ui-design/DESIGN.md` 补充动效 Token（`100ms / 150ms / 200ms` 与 `ease-out / ease-in-out`）及 `--shadow-popover` 映射，经 `pnpm tokens:sync` 生成 `tokens.css`；在 `workbench.css` 落地 `prefers-reduced-motion` 柔和降级、切主题 `.no-transitions`、`[data-resizing="true"]` 拖拽/拉伸抑制与切线程首 2 帧抑制。
  2. **L2 MECE 五类原子 Trait**：落地纯 CSS 交互反馈（`motion-interactive` / `motion-press` / `motion-crossfade`）、浮层进出（`motion-popover` / `motion-backdrop`）、几何伸缩（`motion-collapse`、`AnimatedHeight`、`AnimatedWidth`）、内容事件（`motion-enter` / `motion-pop`）与持续状态（通用 `motion-shimmer`、`motion-pulse`、`anchorToDocumentClock`）。
  3. **L3 `components/ui/` 原语装配**：装配 `Button`、`Dialog`、`Tooltip`、`popoverSurfaceClass`、`CollapsiblePanel`，升级 `motion.tsx`（修复 `AnimatedHeight` 常驻 `overflow-hidden` 裁焦点环、补齐 T3 风格 `AnimatedWidth`、保留 `MotionMenuHighlight`、移除无消费者 `MotionChip`）。
  4. **L4 工作台业务接线与治理**：接入 5 大工作台区域消费点（侧栏、顶栏、对话流、Composer、右侧 Surface 与弹窗）；在 `DESIGN.md` 落盘三档分级与区域地图，扩展 `motion.stories.tsx` 活文档，按需在 `check:conventions` 增补防漂移护栏。
- **非目标（Non-Goals）**：
  - 不引入蓝紫渐变、发光 Glow、无意义粒子或弹跳过冲（`bounce = 0`）；
  - 不在本单顺带全量替换历史 `text-[11px]`/`text-[12px]` 任意字号，不改动后端/Host 协议与存储契约；
  - 不新增桌面端自动化断言测试套件（遵循 ADR 0012，固定走 Desktop 4A 验收）。
- **当前授权**：已获授权建单、迁入独立 worktree 并落盘本计划包；业务代码实现、静态门禁增补、提交、推送与 PR 须另行确认。

## 设计与分析索引

- [design.md](design.md)：6 条核心原则、MECE 四层正交架构、控件三档分级与 5 大区域动效地图、4 道抑制闸门、原语接口与四支柱防腐烂治理方案
- 架构与规范依据：[UI 设计规范](../../../../ui-design/DESIGN.md) · [ADR 0012 Desktop 4A 验收](../../../decisions/0012-desktop-verification-without-test-suite.md)
- 上游参考（本地 `Reference/agent-runtimes/`）：
  - T3 Code：`apps/web/src/components/AnimatedHeight.tsx`、`AnimatedWidth.tsx`、`panelAnimations.ts`、`lib/visibleAnimation.ts`、`index.css`（`.no-transitions`、`@starting-style`）
  - Orca：`src/renderer/src/components/ui/shared-animation-clock.ts`、`lib/window-activity/offscreen-animation-pause.ts`
  - Codeg：`src/lib/chat-motion.ts`

## 开发前检查

1. **模块归属与过载控制**：
   - Token 真值：`ui-design/DESIGN.md` → `apps/desktop/src/styles/tokens.css`（自动生成）；
   - 全局 Trait 与抑制闸门：`apps/desktop/src/styles/workbench.css`；
   - React 测量/装配原语：`apps/desktop/src/components/ui/motion.tsx`、`button.tsx`、`dialog.tsx`、`tooltip.tsx` 及新增轻量 `popover-surface.ts` / `collapsible-panel.tsx`；
   - 业务接线集中在现有消费点（`ui-store.ts`、`right-surface.tsx`、`workbench-shell.tsx`、`sidebar-thread-item.tsx`、`sidebar-project-group.tsx`、`composer-primary-action.tsx`、`conversation-stream.tsx` 等），不向过载文件塞入新动画逻辑。
2. **实现四选一**：以浏览器原生 CSS（`transition`、`@starting-style`、`grid-template-rows`、Base UI `data-starting-style`/`data-ending-style`）+ 轻量 `ResizeObserver` 为主干；仅保留已安装的 `motion/react` 给 `MotionMenuHighlight`（`layoutId` 共享高亮），不引入新第三方动效库。
3. **互斥状态与抑制**：正常交互态与 4 道抑制态（`prefers-reduced-motion` / `.no-transitions` / `data-resizing` / 切线程首 2 帧）互斥，抑制态优先级始终高于局部动效；`AnimatedHeight` 仅在过渡期置 `overflow: clip`，静止态恢复 `visible`。
4. **旧入口退役**：抽象替换 `workbench.css` 中业务命名的 `.sidebar-shimmer` 为 `.motion-shimmer`；移除 6 处重复手写的浮层 `shadow-[var(--popover-shadow)]` 壳；删除无消费者的 `MotionChip`；将 `sidebar-thread-item.tsx` 的 `hidden / group-hover:flex` 迁为 `motion-crossfade`。

## 实施步骤

1. **Step 0 · Worktree 初始化**：运行 `pnpm run worktree:setup` 补齐依赖并验证 `pnpm run check:fast` 基线。
2. **Step 1 · 立底座（L1 + L2）**：
   - 在 `ui-design/DESIGN.md` 落盘「动效与微交互规范」章节及 `yaml design-tokens` 动效/阴影变量，运行 `pnpm tokens:sync`；
   - 在 `apps/desktop/src/styles/workbench.css` 落地 4 道抑制闸门、5 类纯 CSS Trait 及通用 `.motion-shimmer`。
3. **Step 2 · 装原语（L3）**：
   - 重构 `motion.tsx`（T3 风格 `AnimatedHeight` / `AnimatedWidth`、`anchorToDocumentClock`、保留 `MotionMenuHighlight`、删 `MotionChip`）；
   - 装配 `Button`、`Dialog`、`Tooltip`，新增 `popoverSurfaceClass` 与 `CollapsiblePanel`。
4. **Step 3 · Storybook 活文档（评审基线）**：
   - 扩展 `apps/desktop/src/components/ui/motion.stories.tsx`，覆盖全部 5 类 Trait、切主题 `.no-transitions`、拖拽抑制与 `prefers-reduced-motion` 交互演示。
5. **Step 4 · 业务接线、静态护栏与 4A 验收（L4）**：
   - 接线 `ui-store.setTheme` 防闪烁护栏、右侧 Surface/窗口 resize 抑制、切线程首 2 帧抑制、6 处浮层与 10 处折叠区、侧栏悬停交叉淡入与时钟同步扫光、6 态主按钮反馈、对话流新块入场与完成态微关键帧；
   - 按需在 `check:conventions` 增补防漂移规则（禁 `transition-all`、禁业务层私造 `@keyframes`、禁重复 `shadow-[var(--popover-shadow)]`）；
   - 执行 `pnpm run check` 与 Desktop 4A 实页验收（深浅主题切换、拉伸防粘滞、切线程防重播、`prefers-reduced-motion`）。

## 验收与坐标

- **工作树路径**：`/home/cacayue/.t3/worktrees/MyAgent/feat-issue-244-workbenc-53c2b1854ba76959`
- **执行分支**：`feat/issue-244-workbench-motion`
- **基线提交**：`milestone/m1.4 @ a6f79e6b`
- **验证命令**：内环 `pnpm run check:fast`；收口 `pnpm run check` + Desktop 4A 验收（不新增桌面端测试套件）。
- **主仓收口待办**（合并后在主仓执行，不在子 worktree 修改）：回填 `docs/roadmap.json` 中 `m1.4-workbench-motion.issues = [244]`，更新 `docs/plans/README.md` 与 `pnpm progress:sync`，随后归档本计划包。
