---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/674
---

# [治理] 增加架构挑战与实证评审技能

## 验收标准

重大重构评审可从技能索引与决策路由找到 [architecture-challenge](../../.agents/skills/tools/architecture-challenge/SKILL.md)。普通实现不触发，不新增强制门禁。

## 执行步骤（Tasks）

- 登记技能、宿主描述、目录与路由，核对入口。
- 由维护者复核适用边界；若已有规划技能覆盖实证评审，则合并内容并撤销独立入口。

## 验收证据

本地 pnpm run check:fast 的 conventions、skills:check、storyboards 通过。宿主实际触发待复核。
