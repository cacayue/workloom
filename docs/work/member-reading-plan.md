---
milestone: M1.11
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/886
---

# [Docs] 子代理会话读取链路精简与首屏验收

[方案 V2](../plans/2027-01-01-member-reading/PLAN.md) · 已通过，[进入实施](member-reading.md)。目标是从任务行直接阅读获准的成员正文，不等待全员目录与续发资格。保留 [#717](c40-member-access.md) 撤权保护与 [#807](conversation-member-v1.md) 交互，不变更两项验收状态。

## 验收标准

- [x] 区分已知依赖与未测耗时，说明目标授权、历史任务定位、失败恢复和旧轮询退出条件。
- [x] [独立验收](../plans/2027-01-01-member-reading/PLAN.md#独立验收)覆盖延迟、撤权、同一成员多任务和冷热打开预算，明确正确正文才算首屏。

## 执行步骤（Tasks）

- [x] 核对目录、完整详情与普通会话读取的消费者，登记[计划索引](../plans/README.md#当前计划)。
- [x] 定义 S0–S4 的交付顺序和撤旧条件。

## 验收证据

2027-01-01 用户确认通过 V2，实施与验收另见开发工作项。
