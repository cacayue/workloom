---
type: dev-plan
issue: 289
related_issues: []
milestone: M1.5
track: foundation
status: active
code_status: implemented
verify_status: verified-storybook-4a
prs: []
created_at: 2026-12-11
updated_at: 2026-12-11
---

# #289 基于种子 `652v42vc57v2578596bd455` 的 Workloom UI/UX 全局体系重塑与全仓需求对齐

## 目标边界与授权

- **绑定工作项**：[docs/work/m1.5-uiux-loom-atelier-reshape.md](../../work/m1.5-uiux-loom-atelier-reshape.md) · [GitHub Issue #289](https://github.com/cacayue/workloom/issues/289)
- **隔离工作树**：`.worktrees/uiux-loom-atelier-reshape`（分支 `feat/issue-289-uiux-loom-atelier-reshape`，基线 `milestone/m1.5` @ `dc149687`）
- **已实施范围（Wave 0–3）**：
  - **Wave 0（已提交推送）**：建单与隔离 worktree、MECE 方案包（`analysis.md` / `design.md` / `PLAN.md`）、全量重塑 `ui-design/DESIGN.md`（同步编译 `apps/desktop/src/styles/tokens.css`）及全仓 UI/UX 架构/术语/里程碑文档对齐（原提交 `9ab25648` / 当前分支 HEAD `c6602408`）。
  - **Wave 1–3（代码已实现 · Storybook 4A 实机复审 PASS）**：零破绽基础原语与 D1–D7 实拍清零、品牌美学主权/光学材质/签名微交互/Diff 响应式重构、以及 `LiveWorkspaceBrief` 活态首屏与 `Design-Only` 未来空间基线升级；
  - **不包含**（待人工最终验收授权）：Git 提交/推送/提 PR 与关闭工单（工作项保持 `status: open`）。
- **禁止项**：不改动已交付历史里程碑（`M1.1–M1.4`）与只读归档目录（`docs/plans/archive/`）；`apps/desktop` 遵守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) 不设自动化断言测试套件。

## 设计与分析索引

- 现状 26 帧实拍审计与跨文档漂移基线：[analysis.md](analysis.md)
- 种子 `652v42vc57v2578596bd455` MECE 全局 UI/UX 重塑架构：[design.md](design.md)
- 唯一可执行设计规范真值：[ui-design/DESIGN.md](../../../ui-design/DESIGN.md)

## 开发前检查

完整四项检查（归属、实现四选一、多阶段状态、旧入口退役）详见 [design.md §4](design.md#4-开发前四项检查)。

## 实施步骤

### Wave 0 · MECE 方案包与全仓 UI/UX 真值文档重塑（已完成 · 已提交推送）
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
4. 验证通过：`pnpm tokens:check`、`pnpm pm:scan | pnpm pm:check`、`pnpm run check:fast` 全绿，已提交推送（`9ab25648` / 当前分支 HEAD `c6602408`）。
5. 回退条件：全部改动位于独立 worktree，未触及主仓 `milestone/m1.5`，未触碰历史已交付 `M1.1–M1.4` 与 `docs/plans/archive/`。

### Wave 1 · 零破绽基础原语与 7 处实拍硬伤清零（已实现 · 实机复审 PASS）
- **实际落点**：
  - 基础原语：`apps/desktop/src/components/ui/{select.tsx（新增）,select.stories.tsx（新增）,segmented-control.tsx（新增）,segmented-control.stories.tsx（新增）,button.tsx,card.tsx,tooltip.tsx,settings-primitives.tsx}`（新增 Base UI `Select` 与带 `MotionMenuHighlight` 滑块的 `SegmentedControl`，升级 `Button` / `Card` / `Tooltip` / `settings-primitives`，全仓 `apps/desktop/src/` 原生 `<select>` 降至 **0**）。
  - 外壳与设置：`apps/desktop/src/components/workbench/{workbench-shell.tsx,use-overlay-focus.ts,workbench-top-bar.tsx,thread-sidebar.tsx,sidebar-thread-item.tsx,sidebar-project-group.tsx,sidebar-items.tsx,settings-shell.tsx,settings-general-section.tsx,settings-model-picker.tsx,settings-project-panel.tsx,settings-providers-section.tsx,settings-workspace-section.tsx,workbench-settings.tsx}`（400×900 窄屏抽屉全高 + 遮罩 + 焦点纪律；移除运行中顶栏灰条；统一浅/深侧栏层级；设置页清零原生 `<select>` 与窄屏 Tab 滚动渐隐）。
  - 对话核心卡与浮层：`apps/desktop/src/features/thread/{runtime-request-card.tsx,card-frame.tsx,composer.tsx,assistant-turn-footer.tsx,code-block.tsx}`（阻塞审批卡 `Y / A / N` 快捷键与三级按钮权重；模型三栏浮层重构防遮挡；助手回复与代码块复制去重）。
- **验证实证**：
  - 经 `codex/gpt-6.2-sol (high)` 实机复审 **PASS**；
  - `pnpm ui:verify` 32 场景 `consoleErrors: 0 / pageErrors: 0 / overflowX: 0`，D1–D7 桌面端实拍全部清零。

### Wave 2 · 品牌美学主权与物理微交互落地（已实现 · 实机复审 PASS）
- **实际落点**：
  - 光学材质与动效基础设施：`apps/desktop/src/styles/workbench.css`（落地 `--border-specular` / `--border-recessed` 实用类与四道动效抑制门禁）、`apps/desktop/src/components/ui/{provider-glyph.tsx（新增）,motion.tsx}`（新增定制 `ProviderGlyph` 与 `MotionMenuHighlight` 弹簧光流）。
  - 主题命名、离线播放器与 C14 门禁：`apps/desktop/src/i18n/{workbench-resources.ts,settings-resources.ts}`、`apps/desktop/src/components/workbench/settings-general-section.tsx`、`apps/desktop/.storybook/{preview.tsx,README.md}`、`apps/desktop/src/stories/design-only/modals.stories.tsx` 与 `ui-design/storyboards/player.html`（显示名全量迁至 `Loom Obsidian / Loom Vellum`，保留 `localStorage['workloom-theme']` 键值 `'dark' | 'light'` 兼容）；`scripts/conventions/desktop-ui.mts` C14 纳入 `--accent-signal`（实测深色 **4.81:1** / 浅色 **4.71:1**）。
  - 签名微交互与 Diff 面板重构：`apps/desktop/src/features/thread/{draft-hero-layout.tsx,progressive-outline-rail.tsx,turn-run-details.tsx,turn-changed-files-card.tsx,turn-diff-tree-card.tsx}`（Composer 首发停靠单调动效 `y=426.3px → 757.5px`，reduced-motion 跳过位移、切线程不重播；游标大纲轨悬停气泡距正文 `8px`；时间线步骤轨与成果摘要胶囊）；`apps/desktop/src/features/inspector/{diff-tab-view.tsx,diff-mini-tree.tsx,diff-file-body.tsx}`（`< 560px` 紧凑文件选择器与动态右缘渐隐横滚）。

### Wave 3 · Agent-Native 活态首屏与未来空间 Design-Only 升级（已实现 · 实机复审 PASS）
- **实际落点**：
  - 活态首屏：`apps/desktop/src/features/thread/draft-hero-layout.tsx` 升级为 `LiveWorkspaceBrief`（未绑定展示品牌徽标/问候/起手动作；绑定态展示分支、活跃/dirty Worktree 槽位与真实项目运行中线程信号）。
  - Design-Only 未来空间基线：`apps/desktop/src/stories/design-only/{projects.tsx,projects.stories.tsx,knowledge.tsx,knowledge.stories.tsx,canvas.tsx,canvas.stories.tsx,modals.stories.tsx,pull-requests.stories.tsx,thread-tools.tsx,thread-tools.stories.tsx,review-frame.tsx}` 全部完成 Loom Atelier 升级（`canvas` 落地 ADR 0022 三态 + 编号框 + `Space`/`I` 快捷键）。
- **验证实证**：
  - 经 `codex/gpt-6.2-sol (high)` 实机复审 **PASS**；
  - 选中批注对比度实测 Loom Obsidian **16.14:1** / Loom Vellum **16.78:1**，`Space`/`I` 行为正确，默认 32 场景 + 补拍场景 `consoleErrors / pageErrors / overflowX` 均为 **0 / 0 / 0**。

## 验收与坐标

- **起点基线**：`milestone/m1.5` @ `dc149687`
- **Wave 0 提交**：`9ab25648`（当前分支 HEAD `c6602408`）
- **已通过实证**：
  - Wave 0：`pnpm tokens:check`、`pnpm pm:scan | pnpm pm:check`、`pnpm run check:fast` 全绿；
  - Wave 1–3：`codex/gpt-6.2-sol (high)` 实机复审 **PASS**（`pnpm ui:verify` 32 场景及补拍场景 `0 / 0 / 0`，D1–D7 清零，C14 `--accent-signal` 深色 `4.81:1` / 浅色 `4.71:1`，Canvas 选中批注 Obsidian `16.14:1` / Vellum `16.78:1`）。
- **未决事项**：待主协调器完成最终全量门禁复核，并由人工完成终验签字后授权提交、提 PR 与关闭工单（[m1.5-uiux-loom-atelier-reshape.md](../../work/m1.5-uiux-loom-atelier-reshape.md) 保持 `status: open`）。
