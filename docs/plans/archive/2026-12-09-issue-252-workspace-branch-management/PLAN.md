---
type: dev-plan
issue: 252
milestone: M1.5
track: flow
status: archived
code_status: merged
verify_status: pending-e2e
prs: [254]
created_at: 2026-12-09
updated_at: 2026-12-10
---

# #252 工作区与分支管理一期（极简终态）

## 目标边界与授权

- **来源 Issue**：[#252](https://github.com/cacayue/workloom/issues/252)（独立工作树 `.worktrees/workspace-branch-management`，分支 `feat/issue-252-workspace-branch-management`，基线 `milestone/m1.5`）。
- **核心目标**：以“Worktree 是无感隔离容器、分支是目录当前 Git 状态”的第一性原理，打通 Workloom 从新建对话（主目录切分支 / 一键隔离工作树）到设置页安全清理的一期闭环，同时将主界面收口为 **3 个底栏控件** 与 **发消息后只读展示当前分支**。
- **当前授权边界**：
  - 阶段 1（UI 设计 + 同构组件 + 页面级 Story）：已获授权并经人工**签字通过**。
  - Plan 文档落盘：本轮已获明确授权。
  - 阶段 2 已授权实施 Contracts、Host 和 Desktop 接线；本次使用既有测试，不编写测试文件。实现留在工作树供验收。
- **不包含项（留二期）**：图形化推送/开 PR/本地一键合并与冲突解决面板、LLM 自动重命名分支、后台定时 GC、设置页默认基线/目录覆写配置。

## 设计与分析索引

- 完整架构、协议契约、状态机与开发前四项检查：[design.md](design.md)
- 已签字的 UI 同构组件与页面级 Story：[workspace-branch-management.stories.tsx](../../../../apps/desktop/src/components/workbench/workspace-branch-management.stories.tsx)
- 关键参考源码：T3（`BranchToolbar.tsx`、`sharedCheckoutGuard.ts`、`worktreeRemoval.ts`）、codeg（`worktree_convergence.rs`）、Codex App（Local vs Worktree 容器心智）。

## 开发前检查

完整四项检查（模块归属与 `Threads.tsx` 391 行防过载抽离、实现四选一、互斥状态转换、旧入口退役与无破坏性 DB 迁移判定）见 [design.md · 开发前检查](design.md#开发前检查)。

## 实施步骤

| 切片 | 状态 | 改动对象与核心交付 | 验证与回退 |
| --- | --- | --- | --- |
| **Slice 1 · UI 候选与人工签字** | **已签字** | `composer-branch-control.tsx`、`composer-context-strip.tsx`、`workspace-branch-types.ts`、`project-worktrees-section.tsx`、`project-settings-dialog.tsx`、`sidebar-thread-item.tsx`、`thread-hover-card.tsx`、`project-resources.ts`、`workspace-branch-management.stories.tsx` | `pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`（12 帧零溢出零错）；未接线前零影响主路由 |
| **Slice 2 · 共享契约与 Host 只读/切分支能力** | 已实现 | `packages/contracts/src/workspace/` 新增项目 Git 概览、分支列表与 `checkoutBranch` 契约；`apps/server/src/runtime/workspace-git.ts` 实现主目录 Git 状态探测、外部 linked worktree 自动发现、空闲本地分支切换与 `checkout -b`（含活跃 Run 守卫与脏工作区校验） | 跨包变更跑 `pnpm run check && pnpm test`；不修改现有 `listWorktreeSlots` 兼容语义，可按切片回滚 |
| **Slice 3 · 首发惰性建 Worktree 与设置页安全清理** | 已实现 | `packages/contracts/src/runtime/thread-contract.ts` 为 `launch` 扩展可选 `isolateWorktree` 意图；`apps/server/src/runtime/workspace-git.ts` 实现 `~/.workloom/worktrees/<repo>/<slug>` 惰性创建（`--no-track` + 确定性短分支名）与 `removeWorktree`（三重守卫 + 兼容 squash merge 的树差异安全删分支 + 保留历史线程） | 跑 `pnpm run check && pnpm test`；创建失败原子回滚目录与分支，不留孤儿；不改 SQLite 表结构 |
| **Slice 4 · Desktop 真实接线与 4A 实页验收** | 已接线，待实页验收 | 新建 `apps/desktop/src/features/thread/use-workspace-branches.ts` 接入新查询与变更（保持 `Threads.tsx` ≤ 400 行）；接线 `UnifiedComposer`、`ProjectDialogs`、`SidebarThreadItem`；移除 `composer-context-strip.tsx` 旧槽位回退分支并清理临时 UI 类型 | 按 ADR 0012 走 4A：静态检查、同构 Story、离屏观测、真实 Host 实页全流程手测 |

## 验收与坐标

- **当前基线**：`milestone/m1.5` (`0184f01e`) → `feat/issue-252-workspace-branch-management`
- **已通过检查（Slice 1）**：
  - `pnpm tokens:check`：通过
  - `pnpm run check:fast`（`conventions, lint, typecheck, knip`）：通过
  - `pnpm storybook:build`：通过（离线包 `apps/desktop/storybook-static`）
  - `pnpm ui:inspect`：6 组场景 × 双主题（Orca Dark / T3 Light）共 12 帧全部 `overflowX: false`、`consoleErrors: []`、`pageErrors: []`
- **UI 签字记录**：2026-12-09 人工审阅极简终态 5 帧核心截图并确认签字通过。
- **Slice 2–4 验证**：`pnpm run check && pnpm test` 通过（24 个文件，195 个既有测试）；`pnpm tokens:check`、`pnpm storybook:build` 通过。`Threads.tsx` 为 392 行。8 个工作区 Story 的双主题共 16 帧，均无横向溢出、控制台错误或页面异常。
- **真实 Git / 临时 SQLite**：验证脏目录原地建分支、占用分支拒绝切换、隔离首发重放、失败回滚、活跃 Run 拒删及清理后保留线程和首发路径。分支树对比另已验证 squash 合入可删、未合入则保留。
- **待实页验收**：在真实 Host 连接可用 Provider，用临时项目检查草稿切换不建目录、首发才创建隔离工作树；核对侧栏和底栏分支、运行中禁删、脏目录确认，以及清理后原对话可读并能改绑续聊。
