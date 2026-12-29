# 成员如何共享知识，又保留独立判断

[调研索引](README.md) · [F2](../02-collaboration-continuity.md)

## 从派发到返回

下列路径从 agent-runtimes 起算。对比维度是信息如何进入下一位执行者的上下文，不是项目整体排名。

| 快照与依据 | 机制 | Workloom 的选择 |
| --- | --- | --- |
| deepagents @ 39d2372，libs/deepagents/deepagents/middleware/subagents.py:452、841、912–935 | 普通任务从描述形成新消息，过滤父消息、待办及私有状态；Fork 继承讨论和摘要，内部字段依声明式或编译式实现不同。返回 ToolMessage 和许可的变更状态，不倒灌全部轨迹 | 常规委派选择性提供背景、契约和材料；独立评审隔离作者结论；完整分支继承留作探索 |
| agentscope-java @ 9403ae44f，docs/v1/zh/docs/task/msghub.md:26–43（文档） | MsgHub 将参与者消息自动或手动广播给其他观察者，适合圆桌讨论 | 研发团队不需要互看调试过程。仍由主 Agent 判断影响范围并定向追问，避免广播噪声和权限串用 |
| agent-orchestrator @ 57a9be500d，backend/pkg/handoffnote/handoffnote.go:21、161 | Build 无模型调用；优先保留最新轮，前五轮裁剪、更早十五轮逐条简记，余下计数。默认 32000 字符及 96000 字节双限，先裁继承历史 | Host 可直接列出当前输入、未决动作、成员和证据指针。借用确定性组装，不把上游预算当本地默认，不让最新几轮挤掉关键否决 |

## 跨任务记忆的边界

以下路径从 memory-knowledge 起算。

- mem0 @ cae3d8cd，mem0/memory/main.py:314。user_id、agent_id、run_id 限定存取，actor_id 用于主体过滤；自由元数据不能自行增添身份范围。过滤不能替代业务鉴权。按用户、项目、协作目标、线程和执行区分适用范围，不将 Preset 或模型名当长期身份。
- graphiti @ 736cc2a，graphiti_core/utils/maintenance/edge_operations.py:775–830。对已识别的冲突关系检查有效期是否重叠，保留 valid_at、invalid_at 与 expired_at。借鉴失效仍可追溯，不把最新时间当作最高决定权。不为此引入图数据库。
- cross-agent-memory @ ff4fabf，starter/docs/agent-memory/MEMORY.md:7（规范模板）。项目索引连接主题和事故记录，事实核对优先当前代码、运行与检查证据，其次评审过的知识，客户端记忆仅作线索。复用正式项目文档；实际实现与用户目标不符时记录偏差，不能用现状改写目标。

明确的用户偏好经授权才跨任务。一次运行的审批不沉淀；局部猜测先留线程；成员验证过的结论附依据进入可见底稿；跨任务经验经项目流程确认才更新正式知识。Agent 私有历史、临时权限和原生私有推理不进入公共记忆。

## Workloom 已有保障与缺口

[Board 存储](../../../../apps/server/src/persistence/runtime/board-store.ts) 按 rootId、visibility、memberThreadIds 过滤；baseRevision 防并发覆盖、requestKey 防重复，sources 关联依据，supersedes 指向被替代版本。成员不能直接写共同决定。checkDecision 校验单一依据和后续用户输入；不能由核对记录推断同意。

[MCP 指引](../../../../apps/server/src/mcp/mcp-session-registry.ts) 要求按 cursor 拉变化，移除不可见项、替换返回块与 checkedThrough，合并后再推进游标。不同线程位置不可直接比较。Board 不唤醒成员。区分底稿读取游标、作者核对到的输入、执行者实际看到的材料与最终成果。

例：用户 10:00 否决本地缓存，10:05 旧报告抵达，10:10 成员提出反例。保留测量和反例，定向联系受影响者，核对候选是否仍含离线入口。新证据可触发重新讨论，不能自行恢复旧决定。若只更新 Board 而成员继续原方向，F2 未通过。

## 为什么不建通用 Work Scope

以 70d3889c 为复核基线。[委派存储](../../../../apps/server/src/persistence/runtime/delegation-store.ts) 中 recordFollowUp 允许同一成员承接不同任务，notify 能合并多项回执；markDelegationConsumed 仍校验原父线程。成员、消息批次和单次委派都不能代表长期交付。[写入互斥](../../../../apps/server/src/persistence/runtime/queue-store.ts) 按工作目录核对，同目录的两个业务标签不能隔离写入。

F1 按线程和会话取材料；F2 由主 Agent 选择具体委派、线程或预期运行；F3 才需要明确可移交对象。通用 Scope 会重复三者，又无法回答“这个共享契约是否属于登录页”。持续性业务要求靠原话、底稿和后续 Agent 核对，不引入关键词分类、自动禁用规则或定时智能协调器。

[协作式取消](https://learn.microsoft.com/en-us/dotnet/standard/threading/cancellation-in-managed-threads)区分请求与执行者响应；[Codex turn/interrupt](https://developers.openai.com/codex/app-server/)针对具体回合；[Kubernetes Job 暂停](https://kubernetes.io/docs/concepts/workloads/controllers/job/#suspending-a-job)区分保留工作和结束当前执行。只借鉴这些边界，不复制控制器。由主 Agent 对照期望和实际成果，决定是否需要行动。

现有 [attempt-control](../../../../apps/server/src/runtime/attempt-control.ts) 有驱动中断路径，但 [MCP 工具](../../../../apps/server/src/mcp/orchestration-tools.ts) 的 agent_kill 表达取消委派。底层可中断不证明父 Agent 已能单独中断某轮并保留续问。仅当此差距经验证仍存在时，才评估 [F2 候选工具](../02-collaboration-continuity.md)。
