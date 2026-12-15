---
name: debug
description: 只读定位未知根因，给最小反例、位置和修复建议。根因明确且获权才转 build。
---

# debug

从[用户动作](../../../docs/product/README.md)到[实现](../../../docs/architecture/codebase-domain-map.md)，沿原轮证据分清失败、未触发、观测不足。对比正常路径，每次改一个变量，同假设无新证据失败两次停查前提。未复现不等于不可达。列步骤、事实与假设、file:line、影响和建议，不静默兜底或擅扩诊断；获修复权才交 build。

仅阻塞、跨会话或等授权时逐行交接：stage: debug、done: 实证、gate: 缺口、next: 动作与决定人。
