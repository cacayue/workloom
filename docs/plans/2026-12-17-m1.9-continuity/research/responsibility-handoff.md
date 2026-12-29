# 认领运行与移交交付的区别

[调研索引](README.md) · [F3](../03-responsibility-continuity.md)

## Paperclip 的条件认领

agent-runtimes/paperclip @ 4de07b0a40，server/src/services/issues.ts:7983–8058。Issue 的 assigneeAgentId、checkoutRunId、executionRunId 与状态分开。事务内核对进行中、同一负责人、预期旧认领，再检查旧运行是否终态或缺失、新运行是否有效、特殊重试和人工执行阻塞；更新时仍约束旧认领值。

这是同一负责人更换运行，不是跨线程授权。借鉴条件更新与竞争失败后返回最新状态。Workloom 还需人明确指定范围、接手方与候选。不能把“旧记录不存在”直接解释成“没有外部写者”。

## 从 Workloom 已有约束推导接管

1. [审批响应](../../../../apps/server/src/runtime/attempt-control.ts) 核对活跃 Attempt 与 Provider 会话；托管成员不继承永久批准。原请求在原执行解决或明确失效，不能搬成新授权。
2. [canClaimCheckout](../../../../apps/server/src/persistence/runtime/queue-store.ts) 按 cwd 检查活跃写运行和委派待清理状态；[进程登记](../../../../apps/server/src/process/provider-process-registry.ts) 对重启残留提供阻塞线索。断流、确认丢失、取消未确认时，数据库终态可能早于实际退出。需实机核对非委派主线程及异常清理路径，再决定是否补充写者未明标记。
3. [委派终态更新](../../../../apps/server/src/persistence/runtime/delegation-store.ts) 的 settleDelegationCas、cancelTask 对活跃状态做条件更新，竞争失败留下 late_settlement 或 late_cancel。可复用模式，不能据此断言已支持责任移交。
4. [当前结构](../../../../apps/server/src/persistence/runtime/schema.ts) 的 parentThreadId 描述原始关系，不能通过重写父子树移交局部责任。候选方案是稳定范围、责任线程、版本、候选引用和交接记录；视现有对象决定存储形式。

验证需分别观察负责人、执行者、运行和写入占用。两个接手者同时提交，只有一次有效；旧结果按原身份入账，新责任方核对后采用。普通换模型和未移交范围保持原归属。单 Host 内不引入跨机迁移、外部 CLI 物理写租约或独立接管状态机。

## 方案 C 的依据：材料、责任和执行各自独立

本地源码复核基线 70d3889c。单靠自然语言说明无法裁决同一交付的并发接管；反过来，所有对话都建责任对象会重复 Thread、Delegation 与 Board。采用[自然交接与正式接管双路径](../03-responsibility-continuity.md)，将责任登记成本留给确实移责的场景。

| 已有路径 | 对 F3 的约束 |
| --- | --- |
| [线程引用](../../../../apps/server/src/persistence/runtime/thread-reference.ts) 的 referenceSource、hasReference | 核对来源与目标的项目、工作树、历史绑定及实际引用。引用能传材料，不能改变归属；跨工作树不绕过检查 |
| [Board 访问](../../../../apps/server/src/persistence/runtime/board-access.ts) 的 boardScope、authorizeBoard | 根线程、成员与当前运行决定可见范围；接手者不能自动继承整个协作组 |
| [委派存储](../../../../apps/server/src/persistence/runtime/delegation-store.ts) 的 recordFollowUp、markDelegationConsumed | 续问和结果消费绑定原父线程。接手者核对授权证据与原父线程消费回执是两件事 |
| 同一存储中的 notify、batchFields | 多项回执可合成一个通知。授权与归属必须按原委派分别核对，不能仅按通知 ID 路由 |

实施前优先用“原线程离线、两项成果同批到达”检验现有引用能否让 B 独立获得指定证据。若不能，只补获准材料的定位与读取，不放宽父线程鉴权。另核首次交接如何固定同一交付引用；不能用多个随机标识分别登记后宣称已解决竞争。
