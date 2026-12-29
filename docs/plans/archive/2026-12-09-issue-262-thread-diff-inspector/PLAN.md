---
type: dev-plan
issue: 262
milestone: M1.5
track: flow
status: archived
code_status: merged
verify_status: pending-e2e
prs: [264]
created_at: 2026-12-09
updated_at: 2026-12-10
---

# #262 对话变更文件目录树卡片与右侧 Diff 审阅面板

## 目标边界与授权

- **Issue**：[#262](https://github.com/cacayue/workloom/issues/262)
- **目标**：补齐对话流中的回合/工作区变更文件目录树卡片与右侧 `InspectorPanel` Diff 审阅面板，支持在对话内查看压缩目录树与 `+add -del` 统计，点击「打开差异」或单文件在右侧打开复用型 Diff Tab、精准定位文件、切换 Unified/Split 视图及跳回源文件。
- **当前授权**：计划文档与 UI Design Story 已获人工批准签字，授权由 `codex/gpt-6.2-astra` 在本 worktree 顺序实施 Slice 1–4，每批完成后验证、提交并推送。
- **不包含项**：不引入 Monaco Editor；不做 Diff 内就地代码编辑与 PR 级行评论线程。

## 设计与分析索引

- [详细设计与状态机](design.md)（数据结构、契约、压缩树算法、按需调度、渲染与交互规范）
- UI 设计同构候选 Story：`apps/desktop/src/stories/workbench/thread-diff-inspector.stories.tsx`（`Design-Only/Thread Diff Inspector`）

## 开发前检查

1. **模块归属与过载适配**：
   - 共享契约归 `packages/contracts/src/workspace/git-diff.ts`（唯一真源）。
   - 后端只读 Git Diff 与 Shadow Checkpoint 归 `apps/server/src/runtime/workspace-git.ts`（新职责拆至独立 `workspace-git-diff.ts` / `turn-checkpoint.ts`，避免把过载逻辑塞入既有文件）。
   - 前端目录压缩树与统一 Diff 解析纯算法归 `apps/desktop/src/lib/diff-tree.ts`；对话卡片归 `apps/desktop/src/features/thread/turn-diff-tree-card.tsx`；右侧 Diff 视图拆分为 `apps/desktop/src/features/inspector/diff-tab-view.tsx` 与 `diff-file-body.tsx`（由 `InspectorPanel` 调度，不把渲染逻辑塞进 `inspector-panel.tsx`）。
2. **实现选择**：
   - **复用 + 扩展**现有 `TurnChangedFilesCard`、`InspectorPanel`、`useRightPanelStore` 与 `workspace-git.ts`。
   - Diff 渲染器：UI 设计阶段与 MVP 采用纯展示组件 + 轻量 unified diff 解析器（零新增重依赖，遵循 C11）；正式开发阶段视长文件语法高亮需求决定直接接入 `@pierre/diffs`（MIT，Web Worker 异步高亮，与 React 19 兼容，退出成本低：仅替换 `FileDiffCodeBody` 单一适配层）。
3. **多阶段状态与非法转换**：
   - 详见 [design.md](design.md#接口契约与状态机)：`DiffSource`（`checkpoint | git-working | tool-report`）与 `DiffPatchState`（`idle | loading | ready | skipped | error`）；`tool-report` 与 `not_git` 不得伪装为 Git 净变更，且非终态 Run 不触发目录树重建。
4. **旧入口退役**：
   - 现有 `aggregateChanges` 保留为非 Git 目录及无 checkpoint 时的显式降级源（`source: "tool-report"`）；当 Git 摘要或 Turn Checkpoint 可用时自动优先使用 Git 真源。待阶段 2 Shadow Checkpoint 全量稳定后，在后续里程碑评估是否仅保留非 Git 降级路径（负责人：Workloom 主线维护者）。

## 实施步骤（待 UI 签字后执行）

1. **Slice 0（当前阶段 · 设计与人工审查）**：完成 `PLAN.md`、`design.md` 与同构 UI Design Story，运行 `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build` 与离屏截图验收，停在人工签字闸门。
2. **Slice 1（契约 + 后端 Git Diff 只读接口）**：新增 `packages/contracts` Diff 契约与 `apps/server` `gitDiffSummary` / `gitDiffPatch`（含 1000 文件 / 1 MiB / 5 MiB 熔断与二进制判断），运行 `pnpm run check && pnpm test`。
3. **Slice 2（对话流目录树卡片接线）**：将签字后的 `TurnDiffTreeCard` 替换/升级 `TurnChangedFilesCard`，在 `conversation-stream.tsx` 接入真实数据与 `openDiffTab` 回调。
4. **Slice 3（右侧 `InspectorPanel` Diff Tab 接线）**：扩展 `InspectorTab` 与 `useRightPanelStore`，接入视口优先按需拉取（并发 ≤ 2）、`seq` 防竞态、`revealRequestId` 异步定位与跳回源文件 Tab。
5. **Slice 4（进阶 · Shadow Git Turn Checkpoint）**：在 `run-executor.ts` 挂接独立 `GIT_INDEX_FILE` 前后快照与 `refs/workloom/checkpoints/<threadId>/<runId>`，实现历史每轮精准 Turn Diff。

## 验收与坐标

- **基线**：`milestone/m1.5` @ `84f13144`
- **分支 / Worktree**：`feat/issue-262-thread-diff-inspector` · `.worktrees/thread-diff-inspector`
- **本阶段验证命令**：`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`
- **未决事项**：等待人工审阅本计划文档与 Storybook UI 候选后签字，再启动 Slice 1–4 正式开发。
