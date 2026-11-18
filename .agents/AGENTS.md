# Agent 资产维护规则

继承 [根指令](../AGENTS.md)。

## 交付任务路由

交付路由适用于整个 Workloom。按当前任务读取对应入口，无需加载全组 Skill。[Issue 驱动开发流程](../docs/handbook/workflows/issue-driven-development.md) 是规则正文。

| 当前任务 | 读取入口 | 行动条件 |
| --- | --- | --- |
| 接入或恢复交付 | [Issue-first](skills/delivery-operations/github-issue-first-delivery/SKILL.md) | 搜索并优先复用已有 Issue。写入前回读正文、相关评论和批准。确认目标、范围和验收。 |
| 创建、复用或盘点 worktree | [worktree-management](skills/delivery-operations/worktree-management/SKILL.md) | 只读盘点不建 Issue 或 worktree。优先复用已分配的 worktree。新建前确认授权、基线和路径。 |
| 分组、提交或回写 Issue | [提交与回写](../docs/handbook/workflows/issue-driven-development.md#提交与回写)；拆分或拟稿时读 [git-commit-pr-writer](skills/delivery-operations/git-commit-pr-writer/SKILL.md) | 核对暂存差量。执行适用检查。按手册格式回写完整 SHA、分支、同步状态和证据。回读评论；失败时保留待回写内容。 |
| 清理本地分支或 worktree | [clean-branches-and-worktrees](skills/delivery-operations/clean-branches-and-worktrees/SKILL.md) | 核对授权对象。只清 worktree 时不删分支。清理后回读状态。 |

## Agent 资产维护

修改前读取目标、引用方和适用配置。提交前核对正文、链接和受影响的调用方。分别验证声明、宿主加载和实际调用。
复用现有技能与工具。不预建无消费者的策略或服务。禁止提交安装依赖和运行缓存。

| 当前任务 | 入口 |
| --- | --- |
| 修改活动 Skill | [技能库](skills/README.md)。先读目标 `SKILL.md` 和相关测试。不改变宿主加载路径。 |
| 配置 MCP | [MCP 接入](mcp/AGENTS.md) |
| 维护机器策略 | [机器策略](policies/AGENTS.md) |
| 维护研发服务 | [研发工具服务](servers/AGENTS.md) |
| 沉淀工具经验 | [Agent 工具经验](notes/AGENTS.md) |
