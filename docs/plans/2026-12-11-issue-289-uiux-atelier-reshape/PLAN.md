---
type: dev-plan
issue: 289
related_issues: []
milestone: M1.5
track: foundation
status: active
code_status: planning
verify_status: pending
prs: []
created_at: 2026-12-11
updated_at: 2026-12-11
---

# #289 基于种子 `652v42vc57v2578596bd455` 的 Workloom UI/UX 全局体系重塑与全仓需求对齐

## 目标边界与授权

- **绑定工作项**：[docs/work/m1.5-uiux-loom-atelier-reshape.md](../../work/m1.5-uiux-loom-atelier-reshape.md) · [GitHub Issue #289](https://github.com/cacayue/workloom/issues/289)
- **隔离工作树**：`.worktrees/uiux-loom-atelier-reshape`（分支 `feat/issue-289-uiux-loom-atelier-reshape`，基线 `milestone/m1.5` @ `dc149687`）
- **本轮已授权范围（Wave 0）**：
  - 建单与开辟隔离 worktree；
  - 落地 MECE 方案包（`analysis.md` / `design.md` / `PLAN.md`）；
  - 全量重塑 `ui-design/DESIGN.md`（含 `yaml design-tokens` 同步编译 `apps/desktop/src/styles/tokens.css`）及全仓所有涉及 UI/UX 的架构、术语、评审入口与里程碑文档；
  - **不包含**（待 Wave 0 审阅及 Wave 1 Storybook 签字授权后推进）：React 生产组件代码重构、i18n 文案切换、Storybook 新样板间提交、Git 提交/推送/提 PR。
- **禁止项**：不改动已交付历史里程碑（`M1.1–M1.4`）与只读归档目录（`docs/plans/archive/`）；`apps/desktop` 遵守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 不设自动化断言测试套件。

## 设计与分析索引

- 现状 26 帧实拍审计与跨文档漂移基线：[analysis.md](analysis.md)
- 种子 `652v42vc57v2578596bd455` MECE 全局 UI/UX 重塑架构：[design.md](design.md)
- 唯一可执行设计规范真值：[ui-design/DESIGN.md](../../../ui-design/DESIGN.md)

## 开发前检查

完整四项检查（归属、实现四选一、多阶段状态、旧入口退役）详见 [design.md §4](design.md#4-开发前四项检查)。

## 实施步骤

### Wave 0 · MECE 方案包与全仓 UI/UX 真值文档重塑（本轮执行）
1. 落地工作项 `docs/work/m1.5-uiux-loom-atelier-reshape.md` 与计划包 `docs/plans/2026-12-11-issue-289-uiux-atelier-reshape/{analysis,design,PLAN}.md`，挂载至 `docs/plans/README.md`。
2. 整体重塑 `ui-design/DESIGN.md` 为 **Loom Atelier（Loom Obsidian / Loom Vellum）** 体系，更新底部 `yaml design-tokens` 并运行 `pnpm tokens:sync` 同步 `apps/desktop/src/styles/tokens.css`。
3. 按 MECE 归属矩阵同步对齐全仓涉及 UI/UX 的全部现行文档：
   - `ui-design/README.md`
   - `docs/architecture/README.md`
   - `docs/architecture/01-technology-stack.md`
   - `docs/architecture/03-workbench-and-tools.md`
   - `docs/architecture/05-project-management.md`
   - `docs/architecture/10-ui-design-canvas.md`
   - `docs/product/glossary.md`
   - `docs/milestones/M1.5.md`、`docs/milestones/M1.6.md`、`docs/milestones/Later-Workbench.md`、`docs/milestones/Later-Canvas-Collab.md`
4. 验证：`pnpm tokens:check`、`pnpm pm:scan | pnpm pm:check`、`pnpm run check:fast`（含 C14 对比度与全仓链接/规范校验）。
5. 回退条件：全部改动位于独立 worktree，未触及主仓 `milestone/m1.5`，未触碰历史已交付 `M1.1–M1.4` 与 `docs/plans/archive/`。

### Wave 1 · 零破绽基础原语与 7 处实拍硬伤清零（UI 签字闸门）
- **精确文件落点**：
  - 基础原语：`apps/desktop/src/components/ui/{select.tsx（新增）,select.stories.tsx（新增）,segmented-control.tsx（新增）,segmented-control.stories.tsx（新增）,button.tsx,card.tsx,tooltip.tsx,settings-primitives.tsx}`（新增基于 `@base-ui/react` 的 `Select` 与带 `MotionMenuHighlight` 滑块的 `SegmentedControl`，统一 `Button` 主/次/危险三级变体与 `Tooltip` 指针/显式键盘导航触发纪律）。
  - 外壳与设置：`apps/desktop/src/components/workbench/{workbench-shell.tsx,use-overlay-focus.ts,workbench-top-bar.tsx,thread-sidebar.tsx,sidebar-thread-item.tsx,sidebar-project-group.tsx,sidebar-items.tsx,settings-shell.tsx,settings-general-section.tsx}`（400×900 窄屏抽屉全高 `inset-y-0` + `--overlay` 遮罩 + `inert` + 首焦禁自动弹 Tooltip；顶栏去整行灰字横条；侧栏消除浅色发虚投影、统一背景阶跃与细线层级；设置页清零原生 `<select>`、切换 `SegmentedControl`、窄屏 Tab 横向滚动 + 左右边缘渐隐）。
  - 对话核心卡与浮层：`apps/desktop/src/features/thread/{runtime-request-card.tsx,card-frame.tsx,composer.tsx,composer-control.tsx,composer-context-strip.tsx,composer-options.ts,assistant-turn-footer.tsx,code-block.tsx,fence-code.tsx}`（阻塞级审批卡朱砂铜/琥珀脉冲锚点 + 主/次/危险三级权重 + `Y / A / N` 快捷键；模型三栏浮层定位避让告警与柔和 `--border-strong` 聚焦边；消息流与代码块复制操作去重）。
- **验证标准与签字闸门**：
  - `pnpm run check:fast` 零错误、`pnpm storybook:build` 通过；
  - `pnpm ui:verify` 产出 `1440×900` 与 `400×900` 双主题双语对比截图，核对 D1–D7 中 7 处硬伤零复现且零 `consoleErrors` / `pageErrors` / `overflowX`；
  - **严格停在 ADR 0015 Storybook 人工签字闸门**，获人工签字确认后再进入 Wave 2。

### Wave 2 · 品牌美学主权与物理微交互落地（4A 实页验收）
- **精确文件落点**：
  - 光学材质与动效基础设施：`apps/desktop/src/styles/workbench.css`（落地顶部镜面微光边 `--border-specular` 与凹槽内衬边 `--border-recessed` 实用类，并纳入四道动效抑制门禁）、`apps/desktop/src/components/ui/{provider-glyph.tsx（新增）,motion.tsx}`（新增 Codex / Claude / Pi / Antigravity / Generic 定制 `ProviderGlyph`，将 `MotionMenuHighlight` 弹簧光流铺开至侧栏、设置导航、模型三栏选择器与 `SegmentedControl`）。
  - 主题命名与离线播放器：`apps/desktop/src/i18n/{workbench-resources.ts,settings-resources.ts}`、`apps/desktop/src/components/workbench/settings-general-section.tsx`、`apps/desktop/.storybook/{preview.tsx,README.md}`、`apps/desktop/src/stories/design-only/modals.stories.tsx` 与 `ui-design/storyboards/player.html`（显示名全量迁至 `Loom Obsidian` / `Loom Vellum`，保留 `localStorage['workloom-theme']` 键值 `'dark' | 'light'` 零破坏兼容，并在 `scripts/conventions/desktop-ui.mts` 将 `--accent-signal` 纳入 C14 对比度校验）。
  - 签名微交互与 Diff 面板重构：`apps/desktop/src/features/thread/{draft-hero-layout.tsx,progressive-outline-rail.tsx,turn-run-details.tsx,turn-changed-files-card.tsx,turn-diff-tree-card.tsx}`（Composer 连续物理落位、游标大纲轨悬停气泡、时间线织机节拍与回合成果摘要胶囊）；`apps/desktop/src/features/inspector/{diff-tab-view.tsx,diff-mini-tree.tsx,diff-file-body.tsx}`（`< 560px` 窄宽可折叠文件树/紧凑文件选择器 + 长行末尾柔和渐隐横向滚动）。
- **验证标准与签字闸门**：
  - `pnpm run check && pnpm test` 全绿；
  - `pnpm ui:verify` 双主题/双语/宽窄屏离屏观测全绿，并在真实 Host 实页完成 4A 验收（含主题切换零闪烁、切线程零重播、`prefers-reduced-motion` 降级与 Diff 宽窄屏响应）。

### Wave 3 · Agent-Native 活态首屏与未来空间 Design-Only 升级
- **精确文件落点**：
  - 活态首屏：`apps/desktop/src/features/thread/draft-hero-layout.tsx`（升级为 `LiveWorkspaceBrief`，未绑定项目展示品牌徽标 + Display 问候 + 高频起手动作，绑定项目展示活跃 Worktree 槽位、未提交改动数与待处理信号）。
  - Design-Only 未来空间基线：`apps/desktop/src/stories/design-only/{projects.tsx,projects.stories.tsx,knowledge.tsx,knowledge.stories.tsx,canvas.tsx,canvas.stories.tsx,modals.stories.tsx,pull-requests.stories.tsx,thread-tools.tsx,thread-tools.stories.tsx}`（按 Loom Atelier 视觉语言重构决策卡双列对比、验收证据卡矩阵、Display 领域概览与 ADR 0022 `design-studio` 画布三态）。
- **验证标准与签字闸门**：
  - `pnpm run check:fast` + `pnpm storybook:build` + `pnpm ui:inspect` 覆盖全部更新后的 `Design-Only` 场景双主题截图；
  - 人工终验签字确认完整视觉基线。

## 验收与坐标

- **起点基线**：`milestone/m1.5` @ `dc149687`
- **Wave 0 必跑命令**：
  - `pnpm tokens:sync && pnpm tokens:check`
  - `pnpm pm:scan | pnpm pm:check`
  - `pnpm run check:fast`
- **未决事项**：Wave 1 实施前需用户审阅并确认 Wave 0 的 Loom Atelier 视觉规范与双主题命名，授权进入代码改造与 Storybook 签字迭代。
