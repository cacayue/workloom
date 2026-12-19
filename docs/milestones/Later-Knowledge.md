---
code: Knowledge
title: 领域知识库、在线记忆与代码图谱
status: draft
order: 20
---

## 价值闭环

同一项目的下一位 Agent 能找到上次纠正，核对当前分支后采取正确行动。首版含前台查读和纠错、手动与空闲 Dream。整理找回漏记，提炼适用条件；另一任务验证后才推广为项目最佳实践。新反例能修订或退役旧建议。自动整理默认关闭。

[开发计划](../plans/2026-12-19-project-memory/PLAN.md)已确认，里程碑仍为草案，未启动实施。

## 本阶段不做（Non-Goals）

不做跨项目召回、跨机同步、全局画像和自动发布规则。代码图谱独立分期，不阻断项目记忆。

## 架构方向

- [决策与取舍](../decisions/0033-project-memory-and-dream.md) · [运行边界与增量恢复](../decisions/0034-memory-scope-and-dream-recovery.md)
- [索引、双链与按需检索](../architecture/07-knowledge-memory.md#索引双链与按需检索)
- [可控离线整理（Controlled Dream）](../architecture/07-knowledge-memory.md#可控离线整理controlled-dream)
- [先由 Host 筛选再交给 Agent](../architecture/06-code-intelligence.md#先由-host-筛选再交给-agent)
