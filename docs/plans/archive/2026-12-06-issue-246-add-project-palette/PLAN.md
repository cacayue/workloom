---
type: dev-plan
issue: 246
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [247]
created_at: 2026-12-06
updated_at: 2026-12-06
---

# M1.4 添加项目命令面板与宿主目录选择器（#246）

## 目标边界与授权

- **Issue**：[#246](https://github.com/cacayue/workloom/issues/246)（`M1.4: 对话底座重构与完整交互闭环` · `track:flow`）
- **范围（In Scope）**：
  1. **UI 签字阶段（本轮）**：交付纯展示原语 `CommandPaletteFrame`、同构组件 `AddProjectPalette`（`sources` → `browse` / `new-project` 三视图栈）与页面级 Storybook 场景，停在 UI 人工签字闸门。
  2. **Dev 接线阶段（UI 签字后按授权推进）**：新增独立 `filesystemContract.browseDirectories` 契约与 Host 只读目录枚举实现，兼容 `~` 展开与根目录分层策略，接入 `ProjectDialogs` 并移除旧 Tab 表单 `AddProjectDialog` 及未接线的 `onCheckDirectory` 死代码。
- **非目标（Non-Goals）**：不做远端 `Git URL` / `GitHub 仓库` 克隆（留作来源扩展槽位，不放死入口）；不做桌面原生文件管理器桥接；UI 阶段不改共享契约、Host 后端与真实业务写逻辑。
- **当前授权**：已授权建单（#246）、创建 worktree（`feat/issue-246-add-project-palette`）、落盘本计划包与 UI 设计签字稿；Dev 接线、写测试、提交与 PR 须在 UI 签字后另行确认。

## 设计与分析索引

- [design.md](design.md)：T3 对标分析、`filesystemContract.browseDirectories` 契约与安全边界、四视图状态机与键盘矩阵、Codex (`gpt-6.2-astra medium`) 审查修订清单。
- 参考源码：`Reference/agent-runtimes/t3code`（`CommandPalette.tsx`、`CommandPaletteContent.tsx`、`packages/client-runtime/src/state/filesystem.ts`、`apps/server/src/workspace/WorkspaceEntries.ts`）。
- 现行规范：[DESIGN.md](../../../../ui-design/DESIGN.md) · [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)。

## 开发前检查

1. **模块归属与过载适配**：
   - 通用外壳归属 `apps/desktop/src/components/ui/command-palette.tsx`（C11 纯展示原语）；路径拆分与补全纯函数独立至 `add-project-palette-logic.ts`；视图栈组件归属 `add-project-palette.tsx`（单文件控制在 350 行内，避免过载）。
   - 后端目录枚举归属独立 `filesystemContract` 与 `apps/server/src/runtime/`，不混入强依赖 `projectId` 的 `projects.searchFiles`。
2. **实现四选一**：复用现有 `@base-ui/react/dialog`、`Button`、`Kbd`、`Badge`、`popoverSurfaceClass` 与 `ProjectDialogs` 的 mutation 所有权，仅补齐轻量命令面板外壳原语与宿主目录枚举查询。
3. **互斥阶段与非法转换**：
   - 跨目录切换不启用 `keepPreviousData`，旧目录行不可点击、不可补全、不可推导提交目标；
   - `missing` / `notDirectory` / `unreadable` 均禁止确认提交；纯模糊匹配（仍有候选目录且无精确项）禁止直接提交，仅在合法 `ready` 非根目录内输入全新有效目录名且零候选匹配时切换为「创建并添加」，绝不回退登记父目录；
   - IME 组合态禁止触发提交、导航、来源自动切换与 Dialog 关闭；pending 提交期禁止关闭与重复触发。
4. **旧入口清理**：UI 阶段暂保留 `AddProjectDialog` 与 `ProjectDialogs` 原接线以保证主流程零回归；UI 签字后在 Dev 切片内同批切换 `ProjectDialogs` 消费 `AddProjectPalette`，并删除旧 `add-project-dialog.tsx` 与未接线的 `onCheckDirectory`/`DirectoryCheck`。

## 实施步骤

1. **Step 1（本轮 · UI 签字稿）**：新增 `command-palette.tsx`、`add-project-palette-logic.ts`、`add-project-palette.tsx`、`add-project-palette.stories.tsx` 与 i18n 键；执行 `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build` 与离线观测后停在签字闸门。
2. **Step 2（签字后 · 契约与 Host）**：新增 `filesystemContract.browseDirectories`（含非跨站/loopback 来源校验与跨请求共享 symlink 并发预算）、`registerProject`/`createProject` 入口 `~` 展开与新登记禁根策略（不改共享 `directory()`）。
3. **Step 3（签字后 · 前端接线与清理）**：在 `api.ts` 接入 `browseDirectoriesQuery`，在 `project-dialogs.tsx` 替换旧弹窗并清理死代码，执行 `pnpm run check && pnpm test` 与 4A 实页验收。

## 验收与坐标

- **基线**：`milestone/m1.4` @ `8c94cbd6d05e36a3572a671f4e05ad8014667cba`；worktree `.worktrees/add-project-palette`（`feat/issue-246-add-project-palette`）。
- **本轮验证命令**：`pnpm tokens:check && pnpm run check:fast && pnpm storybook:build` + `pnpm ui:inspect`。
- **待决事项**：UI 签字通过后确认是否同时授权 `apps/server` 新增 Vitest 单元测试。
