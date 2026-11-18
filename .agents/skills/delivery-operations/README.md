# 交付操作

按当前动作选择入口。以 [Workloom 开发流程](../../../docs/handbook/workflows/issue-driven-development.md) 为规则正文。

| 当前动作 | 读取入口 | 完成条件 |
| --- | --- | --- |
| 开始或恢复交付 | [Issue-first](github-issue-first-delivery/SKILL.md) | 回读 Issue 的任务合同。 |
| 创建、复用或盘点 worktree | [worktree-management](worktree-management/SKILL.md) | 确认工作区、基线与归属。 |
| 分组、提交或回写 | [提交与回写](../../../docs/handbook/workflows/issue-driven-development.md#提交与回写) · [提交消息与分组](git-commit-pr-writer/SKILL.md) | 核对暂存差量。完成适用检查。回读 Issue 评论。 |
| 清理本地分支或 worktree | [清理 Skill](clean-branches-and-worktrees/SKILL.md) | 核对明确授权的清理对象。回读清理后的状态。 |

只读调查无需创建 Issue 或 worktree。提交不授予推送、合并、发布或关闭权限。其他交付 Skill 按各自的适用仓库与前置条件使用。
