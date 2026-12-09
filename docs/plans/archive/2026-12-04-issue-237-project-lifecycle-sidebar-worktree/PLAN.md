---
type: dev-plan
issue: 237
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [243]
created_at: 2026-12-04
updated_at: 2026-12-04
---

# M1.4 项目生命周期、常驻侧边栏交互与 Worktree 管理（#237）

## 目标边界与授权

- **父 Issue**：[#237](https://github.com/cacayue/workloom/issues/237)（`M1.4: 对话底座重构与完整交互闭环` · 能力槽 `m1.4-project-worktree-rename-ui`）
- **子切片**：
  - **S1（`track:foundation` · `blockedBy: None`）**：[#238](https://github.com/cacayue/workloom/issues/238) — 项目生命周期、线程软归档恢复与 Worktree 默认规则创建契约及 Host 实现
  - **S2（`track:flow` · `blockedBy: None` · UI 签字闸门）**：[#239](https://github.com/cacayue/workloom/issues/239) — 项目常驻侧栏、项目设置/新建弹窗、右键菜单、悬停详情卡、Undo 条与 Composer Worktree 面板签字稿
  - **S3a（`track:flow` · `blockedBy: #238, #239`）**：[#240](https://github.com/cacayue/workloom/issues/240) — 项目生命周期（新建/接入/设置/归档）、空项目常驻侧栏与 Composer 内联 Worktree 接线
  - **S3b（`track:flow` · `blockedBy: #238, #239`）**：[#241](https://github.com/cacayue/workloom/issues/241) — 侧栏浮起选中态、线程右键菜单、未读水位线、单例悬停详情卡、意图预取与底部 Undo 撤回接线
- **范围（In Scope）**：
  1. **项目全生命周期管理**：新建本地目录项目（可选 `git init`）与接入已有目录双模式、空项目常驻侧栏（彩色徽标 + 折叠持久化 + 聚合状态圆点）、项目右键菜单、项目设置弹窗（改名、路径复制、置顶、Worktree 槽位管理、软归档与恢复）。
  2. **Worktree 展示与切换边界**：保留既有 `GET/POST /api/projects/{projectId}/worktree-slots` 基础契约；UI 仅提供 Composer 主目录/已有槽位切换与项目设置只读槽位概览（不在 UI 强制手动建删 Worktree，复杂创建/清理编排交由后续独立 CLI 与工作流灵活组合）。
  3. **线程软归档与侧边栏交互升级**：无硬删除，新增 `archived_at` 软删除与底部嵌入式 Undo 撤回条；对齐 T3 侧边栏行状态机、视觉退让规则、未读水位线回拨（标为未读）、线程右键菜单全套动作、单例共享悬停详情卡与 150ms/0ms 意图预取。
- **非目标（Non-Goals）**：
  - 不做任何物理硬删除（不删磁盘项目目录、不删 Git worktree 目录、不删 SQLite 历史决定与 Attempt 轻引用）；
  - 不做远端仓库 Clone 接入、不做多机环境与跨机克隆；
  - 不实现 `ProjectScript` 脚本执行器（留待后续里程碑）；
  - 不做全局三层微动效原语层（归属独立能力槽 `m1.4-workbench-motion`）。
- **当前授权**：已获授权建单、迁入独立 worktree 并落盘本计划包；业务代码实现、写测试、提交、推送与 PR 须另行确认。

## 设计与分析索引

- [design.md](design.md)：项目全生命周期状态机、Worktree `wl-feature-time` 默认规则、线程软归档与 T3 侧边栏状态机/悬停卡/意图预取详细设计
- 架构依据：[项目选择与执行绑定](../../../architecture/02-runtime-and-providers.md#项目选择与执行绑定) · [产品术语表](../../../product/glossary.md) · [UI 设计规范](../../../../ui-design/DESIGN.md)
- 上游参考（`Reference/agent-runtimes/t3code`）：
  - Worktree 受管目录与创建：`apps/server/src/vcs/GitVcsDriverCore.ts`、`apps/server/src/worktreesDirectory.ts`
  - 侧边栏状态机与未读水位线：`apps/web/src/components/Sidebar.logic.ts`
  - 右键菜单、项目设置与新建项目：`apps/web/src/components/Sidebar.tsx`、`threadActionMenu.logic.ts`、`settings/ProjectSettingsPanel.tsx`、`CommandPaletteAddProject.tsx`
  - 悬停卡、预取与 Undo 提示：`ThreadHoverCard.tsx`、`sidebar/useThreadIntentPrefetch.ts`、`sidebar/SidebarThreadUndoNotice.tsx`

## 开发前检查

1. **模块归属与过载适配**：
   - 契约层：`packages/contracts/src/workspace/projects-contract.ts`、`packages/contracts/src/runtime/thread-contract.ts`、`thread.ts`；
   - Host 持久层与运行时：`apps/server/src/persistence/runtime/schema.ts`、`workspace-store.ts`、`thread-read-store.ts`、`apps/server/src/runtime/workspace.ts`、`runtime-host.ts`、`apps/server/src/transport/http/routers.ts`；
   - 桌面端：`apps/desktop/src/stores/ui-store.ts`、`apps/desktop/src/components/workbench/`（`thread-sidebar.tsx`、`sidebar-items.tsx`、`sidebar-status.ts` 及新拆出的项目/线程弹窗、右键菜单、悬停卡、Undo 条）与 `apps/desktop/src/features/thread/composer.tsx`。
   - 过载控制：`thread-sidebar.tsx` 当前 326 行、`composer.tsx` 接近 300+ 行，新增弹窗、右键菜单、悬停详情卡、Undo 撤回条与 Worktree 内联表单须拆分为独立单责组件文件，禁止把所有逻辑堆回 `thread-sidebar.tsx` 或 `composer.tsx`。
2. **实现四选一**：
   - 项目创建/改名/软归档、Worktree 创建/移除槽位、线程软归档/恢复均在现有 oRPC + Drizzle SQLite + `createWorkspace` / `RuntimeHost` 架构内扩展，不引入第二套存储或独立进程；
   - 右键菜单、悬停卡、弹窗复用现有 `@base-ui/react` 原语与语义 Token，不引入重型第三方菜单/Toast 库；
   - 未读水位线复用现有 `ui-store.threadLastVisitedAt`（增加回拨方法 `markThreadUnread`），不新增独立布尔字段。
3. **互斥阶段与非法转换**：
   - 详见 [design.md · 接口契约与状态机](design.md#接口契约与状态机)：运行中（存在 `activeRun`）的线程禁止 `settle` 与 `archive`（返回 `409 Conflict`）；存在运行中线程的项目/Worktree 槽位禁止 `archive` / `deleteSlot`（返回 `409 Conflict`）；已归档线程必须先 `restore` 才允许发送消息；仅对存在已完成 Run 且非运行中的线程开放「标为未读」。
4. **旧入口退役与回退边界**：
   - 移除 `thread-sidebar.tsx` 中的内存 `useState` 折叠态，统一由 `ui-store` 持久化接管；
   - 移除 `thread-sidebar.tsx` 仅按 `unpinnedRows` 分组导致空项目消失的旧过滤逻辑，改为以全部 `active` 项目为骨架渲染；
   - 不保留硬删除入口或临时兼容开关。

## 实施步骤

### 阶段 1 · S1 后端契约与 Host 实现（#238 · `track:foundation`）

1. **契约扩展**（`packages/contracts`）：
   - `projectsContract` 新增：`create`（`POST /api/projects/create`）、`update`（`PATCH /api/projects/{projectId}`）、`archive`（`POST /api/projects/{projectId}/archive`）、`restore`（`POST /api/projects/{projectId}/restore`）、`createWorktreeSlot`（`POST /api/projects/{projectId}/worktree-slots/create`）、`removeWorktreeSlot`（`DELETE /api/projects/{projectId}/worktree-slots/{worktreeId}`）；
   - `threadsContract` 与 `threadSchema` 新增：`archivedAt` 可空时间字段、`archive`（`POST /api/threads/{threadId}/archive`）、`restore`（`POST /api/threads/{threadId}/restore`）。
2. **SQLite 迁移与持久层**（`apps/server/src/persistence/runtime/`）：
   - `threads` 表增加 `archived_at` 列与列表索引，确保现有数据库平滑迁移且不破坏既有数据；
   - `workspace-store.ts` 与 `thread-read-store.ts` 实现项目改名/软归档/恢复、槽位移除、线程软归档/恢复及默认列表过滤 `archived_at IS NULL`。
3. **Host 运行时与 Git Worktree 默认规则**（`apps/server/src/runtime/workspace.ts`、`runtime-host.ts`）：
   - 实现 `createProject`（路径合法性与非存在校验 → `mkdir` → 按需 `git init` → 自动登记）；
   - 实现 `createWorktreeSlot`（受管根目录 `~/.workloom/worktrees/<repoName>/`，非根目录校验；分支默认 `wl-<feature>-<YYYYMMDD-HHmm>` 防重名递增；`git branch` + `git worktree add` → 自动登记）；
   - 实现 `archiveThread`（运行中拦截 + 回收空闲会话 + 广播 SSE 增量事件）与 `restoreThread`（广播 SSE 恢复）。
4. **验证**：运行 `pnpm run check && pnpm test`（未获写测授权不增改测试文件）。

### 阶段 2 · S2 UI 签字稿（#239 · `track:flow` · 人工签字闸门，可与 S1 并行）

1. 按 `workloom-ui-design` 交付同构 TSX 组件与全状态 Storybook 签字稿：
   - 空项目常驻侧栏（含 0 线程空态、折叠聚合圆点、浮起选中态、视觉退让态）；
   - 单例共享悬停详情卡（`ThreadHoverCard`）；
   - 顶部双模式「接入已有 / 新建项目」弹窗；
   - 「项目设置」弹窗（基本信息 + Worktree 槽位管理 + 软归档危险区）；
   - 项目右键菜单、线程右键菜单（含行内/弹窗重命名）；
   - 侧栏底栏嵌入式 Undo 撤回条（`SidebarUndoNotice`）；
   - Composer 内联 Worktree 面板（新建 `wl-<feature>-<time>` 实时预览 + 登记已有路径）。
2. **签字闸门**：运行 `pnpm run check:fast` 与 Storybook / 4A 离线观测，取得人工 UI 签字后方进入 S3a / S3b。

### 阶段 3 · S3a 项目生命周期与 Composer Worktree 接线（#240 · `track:flow`）

1. 扩展 `ui-store.ts` 持久化 `collapsedProjectIds` 与 `pinnedProjectIds`；
2. 接线空项目常驻侧栏、顶部双模式添加/新建项目弹窗、项目右键菜单与项目设置弹窗；
3. 接线 Composer 内联新建 Worktree（实时预览 `wl-<feature>-<time>`、创建后自动选中并刷新 `slotsQuery`）与登记已有路径；
4. 运行 Desktop 4A 验收与 `pnpm run check:fast`。

### 阶段 4 · S3b 侧边栏状态机、右键菜单、悬停预取与 Undo 接线（#241 · `track:flow`）

1. 升级 `sidebar-status.ts` 对齐 T3 五级优先级状态机、视觉退让规则与折叠组聚合圆点；
2. 在 `ui-store.ts` 补齐 `markThreadUnread(id, completedAt)` 水位线回拨；
3. 接线线程右键菜单全套动作（同分支新建、置顶、收尾、重命名、标为未读、按项目筛选、复制子菜单、软归档）与底栏 Undo 撤回条；
4. 接线全侧栏单例共享悬停详情卡与 `useThreadIntentPrefetch`（150ms 悬停预取 / 0ms `pointerdown` / 1000ms 释放窗口，写入 `thread-store` 12 槽 LRU）；
5. 运行 Desktop 4A 全链路实页验收与 `pnpm run check && pnpm test`。

## 验收与坐标

- **工作树路径**：`/home/cacayue/.t3/worktrees/MyAgent/feat-issue-237-project--8b715f23dfbfe71c`
- **执行分支**：`feat/issue-237-project-lifecycle-sidebar-worktree`
- **基线提交**：`milestone/m1.4 @ 128b75c8`
- **验证命令**：
  - 切片内环：`pnpm run check:fast`
  - 跨包契约与合入前：`pnpm run check && pnpm test`
  - 桌面端验收：按 ADR 0012 执行 4A（静态检查、同构 Story、离屏观测与实页验收）
- **主仓收口待办**（合并后在主仓执行，不在子 worktree 修改）：回填 `docs/roadmap.json` 中 `m1.4-project-worktree-rename-ui.issues = [237, 238, 239, 240, 241]`，运行 `pnpm progress:sync` 并归档本计划包。
