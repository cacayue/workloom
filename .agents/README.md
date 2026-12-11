# Agent 能力

本目录服务 Workloom 研发。产品内置 Agent 能力随产品源码管理。

- [skills](skills/)：五个动词、四个专务入口和四个工具；按[任务索引](skills/SKILLS_INDEX.md)选择。
- [notes](notes/README.md)：工具和宿主经验。
- [policies](policies/README.md)：有实际消费者的机器策略。
- [mcp](mcp/README.md)：无密钥接入说明与模板。
- [servers](servers/README.md)：自维护研发服务。

已登记的研发服务 [decision-router](servers/decision-router/README.md) 用于本地决策评分。仓内存在实现不代表服务默认运行或已被宿主加载。遵循 [局部规则](AGENTS.md) 和 [目录职责](../docs/handbook/repository-layout.md)。

[路由表](servers/decision-router/routing-graph.json)由 decision-router 维护。[Pi CLI](skills/delivery-operations/pi-agent-cli/README.md) 原位提供运行命令，不参与技能发现。
