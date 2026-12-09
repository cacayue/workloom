---
type: dev-plan
issue: 257
milestone: M1.5
track: flow
status: active
code_status: in-progress
verify_status: pending
prs: []
created_at: 2026-12-09
updated_at: 2026-12-09
---

# #257 右侧线程级多标签工作面与本地 HTML / Markdown / 文件预览架构

## 目标边界与授权

- **Issue**：[#257](https://github.com/cacayue/workloom/issues/257)（`milestone/m1.5` / Track B `flow`）
- **问题起点**：消息流中 Agent 输出的 `[查看本地 HTML](file:///...)` 被 `react-markdown` 默认 `defaultUrlTransform` 清空为 `href=""`，导致点击直接跳回当前页面；同时需要一个遵循 MECE 原则、可平滑演进到 Diff / 文件树 / 内置浏览器 / 终端的右侧多标签工作面。
- **本期范围（Phase 1 四块闭环）**：
  1. **对话流呈现调整**：在 `message-markdown.tsx` 增加 `urlTransform` 改写 `file://` 与自定义 `a` 组件，本地文件/HTML/代码行号链接渲染为 `<button>` 文件芯片（`FileLinkChip`），消除空 `href` 自跳；外部 `http(s)://` 保持安全外链。
  2. **右侧线程级多标签工作面**：挂载 `InspectorPanel` 与按 `threadId` 独立持久化的 `right-panel-store`，与现有全局 `RightSurface`（`HostOverview` / `ProvidersView`）解耦。
  3. **文本与多格式文件受控显示**：后端抽出 `workspace-file-guard` 并提供 `GET /api/threads/:threadId/workspace-file`；前端统一 `kind: "file"` Tab + Renderer 注册表（HTML 隔离沙箱预览 ↔ 源码、Markdown 预览 ↔ 源码、代码行号高亮、图片预览）。
  4. **MECE 后续扩展位**：新文件格式（PDF/SVG/CSV）仅新增 Renderer 注册；新工作面按 MECE 桶直接扩 `RightPanelTab` 联合类型（Phase 2：`files`/`diff`；Phase 3：`browser`/`terminal`/`thread`），不重构外框。
- **非目标**：本期不实现文件树、Diff、完整内置浏览器与终端的真实业务接线；不开放任意全盘绝对路径直读。
- **当前授权与阶段**：设计与计划已获人工签字批准，已授权由 `codex/gpt-6.2-astra` 依次实施 Phase 1（契约与后端 → 前端接线与直接退役旧 `RightSurface`），并在每次完成后提交推送。

## 设计与分析索引

- [方案对比与 MECE 分析](options.md)：T3 Code / CodeG / Codex 链接处理与右侧面板横向对比、MECE 两层切分与选型取舍。
- [代码架构与契约设计](design.md)：前后端分层、Tab 联合类型与状态机、渲染器注册表、HTML 沙箱安全边界与开发前四项检查。

## 开发前检查

详见 [design.md · 开发前检查](design.md#开发前检查)，核心要点：

1. **归属**：新增 `apps/desktop/src/features/inspector/` 与 `apps/desktop/src/stores/right-panel-store.ts`，后端抽出 `apps/server/src/runtime/workspace-file-guard.ts` 与 `apps/server/src/transport/http/workspace-files.ts`，共享类型归 `packages/contracts/src/workspace-file.ts`。
2. **实现选择**：自建轻量的线程级多 Tab 状态机与渲染器注册表，复用本仓 `attachments.ts` 的路径安全校验原语与 `message-markdown.tsx` 的安全渲染能力，不引入重型外部布局框架。
3. **多阶段状态**：仅在 `file` Tab 内维护 `viewMode: "preview" | "source"` 及请求状态，不新增复杂流式状态机。
4. **旧入口退役**：本次不涉及设置页面，但直接在 Step 4 退役旧 `RightSurface`（移除 `right-surface.tsx` 及其在 `workbench-shell.tsx` 中的 `HostOverview` / `ProvidersView` / `providerId` 挂载，由 `InspectorPanel` 原地接管右侧栏位与 `⌘\` 快捷键），避免后续遗漏。

## 实施步骤

1. **Step 1（已完成）**：方案工作包（`PLAN.md`、`options.md`、`design.md`）落盘，确立 MECE 边界、HTML 沙箱策略与目录落点。
2. **Step 2（已签字通过）**：完成 `Design-Only/Right Inspector Panel` 同构组件与 7 态页面级 Story，通过 `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build` 与双主题 `pnpm ui:inspect` 离屏校验，并获人工签字。
3. **Step 3（Slice 1 · 委派 `codex/gpt-6.2-astra`）**：新增 `packages/contracts/src/workspace-file.ts`；抽出 `apps/server/src/runtime/workspace-file-guard.ts` 并实现 `GET /api/threads/:threadId/workspace-file`；通过校验后提交推送。
4. **Step 4（Slice 2 · 委派 `codex/gpt-6.2-astra`）**：实现 `right-panel-store.ts`、`link-classify.ts` 与文件读取接口，改造 `message-markdown.tsx` 接入 `FileLinkChip`，**直接退役旧 `RightSurface`** 并由 `InspectorPanel` 原地接管右侧栏与 `⌘\`；通过校验后提交推送。
5. **Step 5（验证与交付）**：按 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) 完成桌面 4A 实页验收与全仓 `pnpm run check && pnpm test`。

## 验收与坐标

- **Worktree**：`.worktrees/right-inspector-preview`
- **分支 / 基线**：`feat/issue-257-right-inspector-preview` ← `milestone/m1.5` (`45d7c896`)
- **UI 候选稿与离线包**：`apps/desktop/src/features/inspector/inspector-panel.stories.tsx`（7 态 Story 列表见 [design.md · UI 候选资产](design.md#ui-候选资产与审阅-story)）；离线包位于 `apps/desktop/storybook-static`（`pnpm storybook:preview`）。
- **已通过检查**：`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`（Dark & Light 零报错、零横向溢出）。
- **待决事项**：
  1. 若 `visual-answer` 等技能将本地 HTML 写入工作区外的临时目录，后续按需在 `workspace-file-guard` 中增加显式只读白名单目录或统一落盘到工作区受控产物目录。
