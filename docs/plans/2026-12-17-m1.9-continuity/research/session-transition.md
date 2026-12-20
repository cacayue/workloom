# 执行者切换：连接成功后还缺什么

[调研索引](README.md) · [F1](../01-execution-continuity.md)

## Workloom 现有链路

1. Desktop 的 [会话控制器](../../../../apps/desktop/src/features/thread/use-conversation-controller.ts) 从上次运行选择初始化，由下一条 [发送命令](../../../../packages/contracts/src/runtime/send-command.ts) 携带目标。插话要核对运行实例，切换不能给旧运行改名。
2. [消息受理](../../../../apps/server/src/runtime/send-message.ts) 核待决请求；[Host](../../../../apps/server/src/runtime/runtime-host.ts) prepare 解析目标、策略与 checkout，记录输入和运行上下文。dispatch 在 454 行按 instanceId 找当前绑定，组装显式引用、预设和点名材料；这些块不能证明已补齐其他会话期间的变化。
3. [派发](../../../../apps/server/src/runtime/run-dispatch.ts) → [Session Manager](../../../../apps/server/src/runtime/session-manager.ts) → [prepareEntry](../../../../apps/server/src/runtime/session-entry.ts) 204–281 行。同实例可原地应用或重开；跨实例关闭旧连接，按目标绑定打开。重连不等于新建，也不等于已经追上最新要求。
4. [绑定结构](../../../../apps/server/src/persistence/runtime/schema.ts) 55–62 行以线程、实例为键；[recordIntent](../../../../apps/server/src/persistence/runtime/execution-store.ts) 221–224 行冲突时更新绑定。[默认快照](../../../../apps/server/src/runtime/thread-read.ts) 遍历现有绑定，而按轮读取可从 Attempt 找原生 ID。G1 是默认读取及同步位置风险，不代表旧数据物理删除。优先验证按 Attempt 去重读史及补同步位置，再决定是否需要会话谱系表。

## 两条容易遗漏的消费者

- G2：[notify](../../../../apps/server/src/persistence/runtime/delegation-store.ts) 186–195 行新通知取 parentRunId 的原 selection；Host 430–431 行将队首 selection 交给 prepare。A 派发后切 B，旧成员结果有唤醒 A 的风险。区分历史派发者、现生效执行者、用户已排输入；不能批量重写队列。
- G3：[成员输入区](../../../../apps/desktop/src/components/workbench/delegation-workbench.tsx) 禁选、[追问契约](../../../../packages/contracts/src/runtime/thread-contract.ts) 无新目标、Host sendManaged 拒绝不同实例或模型并使用旧选择、[队列编辑](../../../../apps/server/src/persistence/runtime/queue-store.ts) 限制目标。复用目标解析与委派策略重验，保留历史 actualTarget；不能只解锁 UI。

## 上游与取舍

agent-runtimes/t3code @ 66cc44d75b，apps/server/src/orchestration-v2/：

- ProviderSessionTransitionPolicy.ts:12–88、ProviderSwitchService.ts:64–181 按驱动与续接身份、工作区、运行模式和适配器选择复用、原地切模型、重启续接、新建交接或拒绝。借用判断分支，不照搬存储。
- ContextHandoffService.ts:513–593 区分首次摘要与目标上次看到之后的增量；ContextHandoffDelivery.ts:29–166 区分待投递和实际注入，投递不确定不能假定已接收。packages/provider-core/src/server/handoffBudget.ts:69–132 用预算和指针控制材料。
- ProviderTurnStartService.ts:2076–2135 对占用或结果未知不静默开新会话。区分交接内容投递不明与旧运行是否仍活跃，后者优先阻止重复执行。跨机器 ThreadHandoff 不纳入本期。

Workloom 不另复制上游 turnItems 全文库。优先沿用现有上下文块与 hostInstructions，实施前核验各驱动如何分隔用户原话和 Host 补充材料、历史回显是否重复。是否开放手动“保留线程但开新上下文”仍属交互选项，不是已签字界面。
