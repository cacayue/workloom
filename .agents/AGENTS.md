# Agent 资产维护规则

继承 [根 AGENTS.md](../AGENTS.md)。所有修改先绑定 Issue。

## 交付任务路由

交付路由适用于整个 Workloom。按当前任务读取对应入口，无需加载全组 Skill。[Issue 驱动开发流程](../docs/handbook/workflows/issue-driven-development.md) 是规则正文。

| 当前任务 | 读取入口 | 行动条件 |
| --- | --- | --- |
| 接入或恢复交付 | [Issue-first](skills/delivery-operations/github-issue-first-delivery/SKILL.md) | 搜索并优先复用已有 Issue。写入前回读正文、相关评论和批准。确认目标、范围和验收。 |
| 创建、复用或盘点 worktree | [worktree-management](skills/delivery-operations/worktree-management/SKILL.md) | 只读盘点不建 Issue 或 worktree。优先复用已分配的 worktree。新建前确认授权、基线和路径。 |
| 分组、提交或回写 Issue | [提交与回写](../docs/handbook/workflows/issue-driven-development.md#提交与回写)；拆分或拟稿时读 [git-commit-pr-writer](skills/delivery-operations/git-commit-pr-writer/SKILL.md) | 核对暂存差量。执行适用检查。按手册格式回写完整 SHA、分支、同步状态和证据。回读评论；失败时保留待回写内容。 |
| 清理本地分支或 worktree | [clean-branches-and-worktrees](skills/delivery-operations/clean-branches-and-worktrees/SKILL.md) | 核对授权对象。只清 worktree 时不删分支。清理后回读状态。 |

## Agent 资产维护

活动技能维护在 [skills/](skills/README.md)。目录组织不改变宿主加载路径。

1. 修改技能先读取其 SKILL.md、调用方、配置和相关测试。
2. 复用现有技能与工具，不为未来需要预建策略或服务。
3. policies 必须说明实际消费者和验证方式。
4. mcp 只保存无密钥模板；宿主配置沿真实入口验证。
5. servers 保存研发服务源码；第三方原件留参考区，产品服务留产品源码。
6. notes 保存可复用工具经验，不保存任务进度、用户记忆或产品 ADR。
7. 禁止提交凭据、会话、依赖和运行缓存。
8. 验证受影响消费者，区分声明存在、宿主加载和真实调用。
