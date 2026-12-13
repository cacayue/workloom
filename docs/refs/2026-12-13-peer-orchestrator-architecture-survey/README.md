---
title: 同类编排器源码调研：一次委派如何回到原对话
status: partially-adopted
non_normative: true
source: "Reference/agent-runtimes/ · t3code@66cc44d75b · orca@e6006fc074e · codeg@c38fc4d0e (2026-12-13)"
domains: [orchestration, runtime]
open_questions: ["Codex 同驱动闭环后，哪些跨驱动组合能通过只读与工具可达性验证？"]
adopted_by: ["docs/architecture/09-orchestrator.md", "docs/milestones/M1.7.md"]
---

# 同类编排器源码调研：一次委派如何回到原对话

**M1.7 先验证 Codex → Codex 新上下文，再逐个验证跨驱动组合。** 对 [M1.7 草案](../../milestones/M1.7.md) 来说，最重要的是原对话能取回指定复核者的那一次结果。三个项目都不能仅凭工作区或审批配置证明跨驱动禁写。

## 阅读导航与核心对比

2026-12-13 读取本地 `Reference/agent-runtimes/` 三个 Git 快照。下表链接到分篇中的文件路径、符号和边界；前三篇是静态源码导读，第五篇另引上游 Issue 与 PR 的实测记录。

| 项目与快照 | 工具何时出现 | 结果怎么回来 | 隔离边界 |
| --- | --- | --- | --- |
| [T3 Code](01-t3code-orchestrator.md) · `66cc44d75b` | `prepareMcpSession` 准备能力，`layerDeferredListing` 可延迟列出 | `offerDelegatedCompletionDelivery` 投递父线程 | `resolveRuntimeMode` 限权；另选共享或独立检出 |
| [Orca](02-orca-orchestrator.md) · `e6006fc074e` | `ORCHESTRATION_SKILL_COMMAND_ARGS` 取说明，CLI 调 RPC | 信箱唤醒和 `settleWorkerReport` 分离 | `snapshotCoordinatorChatPermission` 与工作树选择独立 |
| [CodeG](03-codeg-orchestrator.md) · `c38fc4d0e` | `inject_codeg_mcp` 按连接装配，排除不能转交工具的适配器 | `get_tasks_status` 凭句柄查询或等待 | `ConnectionManagerSpawner` 可继承目录，驱动模式可配置 |

## 结论与采纳范围

| 分篇 | 沉淀去向 | 未纳入首期 |
| --- | --- | --- |
| [04 · 横向比较与 M1.7 重规划建议](04-cross-comparison-and-m17-implications.md) | [架构 09 · 只读委派与结果回传](../../architecture/09-orchestrator.md#只读委派与结果回传) 与 [M1.7 四个 Feature](../../milestones/M1.7.md#features)：复用线程，按原运行重读，逐组合验证驱动 | Orca 自由通信、CodeG 同号续跑 |
| [05 · 六类踩坑、优化 PR 与 T3 V1 → V2](05-issues-prs-pitfalls-and-optimizations.md) | [架构 09 · 核心机制](../../architecture/09-orchestrator.md#核心机制设计) 与 [M1.7](../../milestones/M1.7.md)：固定四工具、双层只读、显式取消、可恢复投递与消费反馈 | 通用工具代理、多成员合批唤醒、另建编排引擎 |

[ADR 0023](../../decisions/0023-minimal-readonly-delegation.md) 已将独立执行与只读委派分期。以上采纳指目标设计，不表示 Workloom 已通过驱动实测。01–03 保留为上游源码证据，不作为实现合同。
