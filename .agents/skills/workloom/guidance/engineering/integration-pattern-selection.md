---
id: integration-pattern-selection
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: 集成 消息 异步 队列 路由 幂等 重试 死信 聚合 适配 背压 熔断 编排 Outbox HITL EIP messaging queue routing retry idempotency workflow
enforced_by: pnpm guidance validate + 设计评审
---

# 按失败后的恢复方式选择集成模式

## 六个设计轴

1. **交互**：每个边界选四者之一。调用者需要即时结果，默认同步 RPC；可稍后完成，用异步命令（一个责任方）或事件（已发生的事实）；需要连续看见变化，用带游标的增量流；必须跨重启等待人工审批（HITL），用持久化工作流。
2. **投递与一致性**：按至少一次投递设计。业务写入与 Transactional Outbox 同事务；消费者用稳定业务幂等键将去重与本地效果一起提交。外部调用超时先按键对账，确认未执行才重试；多步提交用 Saga 明确补偿与人工接管，不依赖跨系统 2PC 或恰好一次传输。
3. **契约**：共享线上字段以单源 Zod 定义；事件可用 CloudEvents 风格信封标识来源、类型和事件 ID。反腐层（ACL）用适配器解析 Codex/Pi/ACP/MCP 各自协议，规范器只统一语义相同的字段。
4. **负载与弹性**：控制面传命令与引用，大对象走数据面（Claim Check），取件时鉴权。有界队列满时减速或拒绝；过 TTL 停止执行。瞬态失败限次退避加 Jitter，持续故障熔断，毒丸进 DLQ 并记录原因。
5. **协作**：独立订阅者用 Pub/Sub；有顺序、补偿或审批责任时，让 Process Manager 持久化显式状态机。多 Agent 并行用 Scatter-Gather，派发前定齐套、法定数或部分成功条件；截止或父任务取消时传递取消，隔离迟到结果。
6. **观测与回放**：跨跳透传 traceId，以 causationId 指向直接原因。Wire Tap 脱敏录包，Event Log 保存有序输入及时间、随机值和工具结果；回放复用这些记录，禁发真实副作用。

## 流 1 必答：在 options.md 比较，在 design.md 记录所选答案

1. 谁必须等待什么结果？为什么更简单的交互模型不够？
2. 哪次提交后可确认接收？重投用哪个键，结果未知向谁对账？
3. 哪个边界验证契约、转换协议？大对象由谁保存、授权与过期？
4. 谁持有队列或流程状态？积压、超时、取消、部分失败及人工恢复分别怎样收场？
5. 用哪组标识串起请求和原因？哪些输入必须录下才能无副作用地重现故障？

**红灯**：不默认引入 ESB 或重型总线；不把大载荷塞进消息体；未定义幂等与对账，不直接重试副作用。

按术语反查：[现代与经典集成模式对照](../../../../references/standards/integration-patterns-map.md)。
