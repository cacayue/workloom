---
milestone: M1.10
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/538
---

# 本机 humanizer-zh 复用 Home 正文，保留原技能入口

2026-12-24 用户确认改为按需同步：Home 维护原件，项目保留 Git 跟踪的普通目录。以下链接方案仅作历史记录。

## 验收标准

- [x] 本机 humanizer-zh 链接 Home，原入口可读、正文与权限不变，Codex 发现不变，备份可恢复；不改其他技能、不提交本机路径

## 执行步骤（Tasks）

- [x] 核对目标差量，隔离验证后切换本机链接，复核发现并记录回退条件

## 验收证据

本机原路径与 Home 内容、可执行位一致；Codex 强制刷新前后均为 45 个启用项，名称和解析路径一致，无发现错误。隔离交换回退及 HEAD 独立副本已验证。若 Home 不可用，先核对链接和备份，再恢复原目录。本机链接不提交。

后续主仓快检拒绝技能目录中的符号链接。备份链接目标和正文后恢复普通目录，取消 `SKILL.md` 的 `skip-worktree`，与 Home 和 Git 正文一致。主仓 `pnpm run check:fast` 通过，包含 `skills:check`。
