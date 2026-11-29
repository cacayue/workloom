---
name: worktree-management
description: 盘点、复用或按授权创建 Git worktree。用于确认任务工作区、基线、归属和未提交改动；实际清理使用独立 Skill。
---

# Worktree 管理

在 Workloom 使用本 Skill。先读 [选择 worktree](../../../../docs/handbook/workflows/issue-driven-development.md#选择-worktree)。

## 盘点与复用

1. 用 `git worktree list --porcelain` 列出注册的工作区。
2. 用 `git -C <path> status --short --branch` 核对分支和差量。
3. 用 `git -C <path> rev-parse HEAD` 核对实际提交。
4. 从当前任务与宿主确认归属。遇到 detached HEAD、锁定或路径缺失时，如实记录状态。

只读盘点不创建 Issue 或 worktree。按需检查目标基线的祖先关系。只读盘点默认不 fetch；缓存引用仅作本地证据。查询远端 PR 时单独标注来源。PR 已做 squash merge 时，不用 PR 状态代替分支祖先关系。

## 创建

先执行 [Issue-first](../github-issue-first-delivery/SKILL.md)。交付任务已分配 worktree 时直接核对并复用。
默认从当前活跃的 `milestone/<id>` 开始，治理或热修按合同指定基线。宿主使用 `isolation: "worktree"`，禁止 shell 嵌套创建。并行切片文件不得重叠；子工作区不写 `PROGRESS.md` 与 `docs/dev-plan/README.md`，不启动主仓的 `pnpm dev`。仅在没有宿主绑定要求且任务允许时，使用 `git worktree add -b <branch> <path> <base>`。纯 CLI 使用 `.worktrees/`，路径先用 `git check-ignore` 验证。创建失败时暂停依赖隔离的动作；不要退回共享工作区写入。

## 交接

记录 Issue、路径、分支、HEAD、基线、未提交差量及归属。按需附 PR 状态。盘点结论不授予清理权限；实际清理转到 [clean-branches-and-worktrees](../clean-branches-and-worktrees/SKILL.md)。

参考：[Superpowers 的创建前检查](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/using-git-worktrees/SKILL.md)。
