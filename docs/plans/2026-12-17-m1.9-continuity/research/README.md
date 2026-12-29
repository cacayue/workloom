# 三轮调研索引

[返回计划](../PLAN.md) · Workloom 基线 5c14fd8b。结论取自本地源码、协议及明确标注的文档。下列版本对应本地 Reference 快照；路径从 Reference 起算，可按项目与符号复查。上游能力不等于 Workloom 已接入，源码风险不是实机复现。

| 轮次 | 问题与材料 | 结论归属 |
| --- | --- | --- |
| 1 | Gemini 4 Neon High 对照 Workloom、T3 Code、Codex、Pi、ACP；复核通知入队、出队、会话选择 | [切换链路](session-transition.md)、[恢复机制](context-recovery.md)、[责任边界](responsibility-handoff.md) |
| 2 | OpenCode、Hermes、Deep Agents、Paperclip | [压缩、原话与历史](context-recovery.md)、[认领、自然交接与正式接管](responsibility-handoff.md) |
| 3 | Deep Agents、AgentScope Java、Agent Orchestrator、Mem0、Graphiti、Cross-Agent Memory | [多 Agent 上下文与记忆](multi-agent-memory.md) |

## 补充选型：机制与策略分离

[F1 的检查点、增量与按需读取](context-recovery.md#增量算法如何适配单-host) · [F2 的协调、中断和操作身份](multi-agent-memory.md#为什么不建通用-work-scope)。前述三轮为原始快照，补充取舍按 70d3889c 的工具边界复核。候选能力不计入现有实现。

## 八个断点如何进入验收

| 风险 | 影响 | 归属 |
| --- | --- | --- |
| G1 当前绑定覆盖旧会话，切回缺增量 | 默认历史不完整或恢复旧结论 | F1-B/C · J1/J2 |
| G2 通知沿用原派发模型 | 主线程意外回退 | F1-A · J1 |
| G3 托管成员目标锁定 | 只解锁界面仍被拒绝 | F1-E · J1 |
| G4 跨会话缺少最小背景和增量入口 | 新连接可用但不知道任务 | F1-C、F2-B · J2 |
| G5 自身历史工具可见范围有限 | 无底稿时无法主动补读 | F1-C · J2 |
| G6 压缩事件未贯通 | 无法判断实际发生了什么 | F1-D · J3 |
| G7 运行终态与写者退出可能不同步 | 第二个写者可能过早启动 | F1-A、F3-C · J1/J4 |
| G8 缺少按交付范围的责任移交 | 迟到回执可能被错误采用 | F3 · J4 |

调研曾按切换、驱动、恢复、成员、接管、界面验收分别拆项。现将首次切换与最小恢复一起验收，驱动观测并行，界面随能力交付，V1 只验证集成。Paseo、OpenChamber、Symphony、Multica 等曾列为候选，未据其实现做选型。
