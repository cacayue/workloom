---
id: integration-pattern-selection
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 集成 消息 异步 队列 路由 幂等 重试 死信 聚合 适配 背压 熔断 编排 Outbox HITL EIP messaging queue routing retry idempotency workflow
enforced_by: pnpm guidance validate + 设计评审
---

# 按失败后的恢复方式选择集成模式

在原工作项说明投递、去重与恢复依据，已有方案直接引用。

- 即答 RPC；异步单主命令或事实事件；连续变化用游标流；仅业务明确允许跨重启等待时持久化待办。当前驱动的[待答请求](../../../../../docs/architecture/02-runtime-and-providers.md)在 Host 重启后失效，不能凭旧记录恢复授权或重放命令。独立订阅用发布订阅，有顺序或补偿的流程由状态机负责，不默认上总线。
- 至少一次投递：业务与 Outbox 同提交才确认，消费去重键与效果同提交。外部超时按键对账，确认未执行才重试；多步明确补偿与接管，不靠 2PC。
- 共享线上 Zod；适配器解原协议，仅合并同义字段。大对象单存，消息带引用，明确保存方、取件鉴权和过期。
- 队满减速或拒绝，过期不执行；瞬错限次抖动退避，持续失败熔断，坏消息记因入死信。并行先定齐套、法定数或部分成功，截止或父任务取消传递取消，隔离迟到结果。
- traceId 串联，causationId 指来源；脱敏记录有序输入、时间、随机值和工具结果，回放禁真实副作用。
