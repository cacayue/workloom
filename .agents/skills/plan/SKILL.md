---
name: plan
description: 需求探索、里程碑校准、架构边界设计与收敛可执行实施计划/工作项。何时选：方向未定需头脑风暴取舍、需求澄清与领域建模、按 Feature 拆可独立验收切片、或获授权编写正式 `PLAN.md` 与工作项；何时不选：已有明确计划准备写代码（用 `build`）、排查故障根因（用 `debug`）、验证已有实现（用 `verify`）、纯概念问答或主仓 `DIRECT_FIX` 小修。产出：对话决策草案、按需 BDD 补盲行为列表、或获授权落盘的 `docs/work/<slug>.md` 与 `docs/plans/.../PLAN.md`。
---

# plan

先用 CodeGraph 和源码区分事实、假设与未知；方向未定时在对话中比较取舍。方向确定后按 Feature 的 accept 补齐异常或跨层盲区，定清归属、接缝、状态变化和旧路径退役条件。
1. 先用 `pnpm pm:status` 只读查重。本地建单、远端 `pnpm pm:gh sync` 与切工作树须有对应授权；已获构建型里程碑（`M1.x`）切片交付授权时，可连续完成建单、同步与 `pnpm delivery start` 分支准备。
2. 已批准的计划不自动授予实施权（已显式授予切片交付授权除外）。获得实施授权后交 build；plan 不改生产或测试文件。

已开工的里程碑需要调整范围时，按[里程碑中途调整](../../../docs/handbook/workflows/issue-driven-development.md#里程碑中途调整)处理；启动新构建里程碑前，按[里程碑收口](../../../docs/handbook/workflows/issue-driven-development.md#里程碑收口)核对下游专门人工验收里程碑（`A1`/`A2` 等）已挂载至路线图。

未知根因用 debug，根因已明且获修复授权用 build；verify 对照当前候选，evolve 处理有证据的反复漏检。

涉及跨层用户结果时，按[旅程选取](../verify/USER-JOURNEYS.md#按变更选择旅程)在开发前标注受影响条款、卡片或缺口。对可能扩大的探索写明非目标、投入上限和停止条件。

仅阻塞、跨会话交接或等待授权时输出：

```text
stage: plan
done: 已实证动作与产物
gate: 缺失授权或阻塞条件
next: 下一动作与决定人
```
