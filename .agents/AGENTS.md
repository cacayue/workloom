# Agent 资产维护规则

继承 [根 AGENTS](../AGENTS.md)。

修改前读取目标、引用方和适用配置；提交前核对正文、链接和受影响的调用方，并分别验证声明、宿主加载与实际调用。复用现有技能与工具，禁止预建无消费者的策略或服务，禁止提交安装依赖与运行缓存。

交付流程（Issue 接入、worktree、提交回写、分支清理）由 [Issue 驱动开发](../docs/handbook/workflows/issue-driven-development.md) 与 [交付操作技能](skills/delivery-operations/README.md) 维护。

| 资产域 | 入口 | 核心约束 |
| --- | --- | --- |
| 活动技能 (`skills/`) | [技能维护规则](skills/AGENTS.md) · [技能库](skills/README.md) | 不改变宿主加载路径；外部技能自带规则不覆盖根规则 |
| 离线参考 (`references/`) | [资料准入](references/README.md) | 随仓只读，不参与技能发现 |
| MCP 接入 (`mcp/`) | [目录说明](mcp/README.md) | 只保存无密钥模板，不复制宿主私有配置；核对权限与加载路径后再验证调用 |
| 机器策略 (`policies/`) | [目录说明](policies/README.md) | 只维护有实际执行器的策略，注明消费者、入口与验证命令；文件存在不等于生效 |
| 研发工具服务 (`servers/`) | [目录说明](servers/README.md) | 只维护自研工具服务（第三方留 `Reference/`，产品服务留产品源码）；常驻服务须明确负责人、生命周期与恢复方式 |
| Agent 工具经验 (`notes/`) | [目录说明](notes/README.md) | 只沉淀可复用的工具/宿主经验，记录适用版本、修订失效条目并保留原证据 |

上述 `mcp/`、`policies/`、`servers/`、`notes/` 任一目录产生独立复杂约束时，再按需拆分局部 `AGENTS.md`。
