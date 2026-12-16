# 源码案例与采集链路

[返回计划](PLAN.md) · 上游链接对应本地 Reference 快照：DSH `841f76d3`、Codex `39e7013b`、T3 Code `66cc44d7`。以下是源码核查与设计建议，社区插件仅作公开案例参考，不代表已安装或兼容实测。

## 三套源码，分别解决三个问题

### DSH：同一批事件，怎样同时画时间轴、算统计？

[事件词表](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/core/session/src/known-event-types.ts#L22) → [会话事件监听](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/session/session-projection/src/index.ts#L309) → [统计归并](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/session/session-stats/src/projection.ts#L127-L182)。先读这三处。在同一会话内，模型阶段按轮和步骤匹配，工具用 callId 配对。完成一次就移除待匹配项，重复结果不会多算。

图形界面另读[工具定义](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/trajectory-tool-definition.ts#L56-L84)、[轨迹快照构建器](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/trajectory-snapshot-builder.ts#L151)与[时间轴](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/TrajectoryTimeline.tsx#L51-L69)。统计与界面是两种读法。首 token 分段需要完整且有序的时间戳，缺一个就不画。

**可借鉴：** 在 Workloom 用同一批业务事实生成时间轴和汇总，不从聊天文本猜调用。并行工具时长的总和可以大于本轮用时，不能拿它当作用户等待时间。

### Codex：首次响应到底是什么？

[回合计时](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/core/src/turn_timing.rs#L504-L550)分别登记首次 token 和首条消息。推理增量也可能触发前者。[回合耗时分解](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/core/src/turn_timing.rs#L44-L62)把用户等待、工具、推理、额外开销和未知时间分开。[指标发布](https://github.com/openai/codex/blob/39e7013b3fe7639f6f64e5dd3c0f9ed16729dc4c/codex-rs/otel/src/events/session_telemetry.rs#L396-L406)把同一次测量写到指标与事件。

**可借鉴：** 首次驱动活动、首段非空助手正文、桌面可见正文分别计时。当前 Workloom 的 Codex 完成映射取回合起止，不能由此推算模型首 token。只有驱动明确提供原生指标及定义时才单列。

### T3 Code：怎样让诊断故障不拖住对话？

[客户端导出](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/web/src/observability/clientTracing.ts#L84-L133) → [Host 接收](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/http.ts#L438-L465) → [接收器](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/observability/BrowserTraceCollector.ts#L14-L24) → [异步缓冲与恢复](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/packages/shared/src/observability.ts#L424-L532)。[装配入口](https://github.com/pingdotgg/t3code/blob/66cc44d75b95b76933443b6864054a5354d52c27/apps/server/src/observability/Observability.ts#L44-L78)把本地记录和可选外发分开，还能看到写入开销。

**可借鉴：** 限制队列和单批大小，写入跟不上时统计丢弃量，恢复后标出缺口。不要让导出请求再次产生追踪。只借鉴处理方式，不复制 T3 的文件存储和网络拓扑。

### 哪些界面值得借鉴

- [Session Profiler](https://github.com/jkzing/dsh-session-profiler)：用分类泳道分开模型、工具和等人；从慢调用榜定位到原区间。作为首版交互参考。
- [Task Graph](https://github.com/KevinZhangNothing/dsh-task-graph) 与 [dsh-maze](https://github.com/lamost423/dsh-maze)：用有来源的节点画委派和失败分支。实时窗口可能不完整，不能用已加载行数计算全线程总量。
- [LoongSuite](https://github.com/loongsuite/dsh-plugin)：按步骤组织模型调用、重试与工具，向外部系统发 OTLP。它能监听 DSH 内部流，Workloom 的外部执行器不一定公开这些信息。
- [Claude Code](https://code.claude.com/docs/en/monitoring-usage#span-hierarchy)：把工具的权限等待和执行时间分开。Workloom 只有在请求与调用能明确配对时才做同类拆分。

不直接扫描驱动私有日志：格式、鉴权和保留期限各不相同。也不增设模型代理或常驻收集服务。若本机数据无法回答跨设备问题，再评估标准导出。

## 从发送到屏幕

左列链接到当前实现。右列区分已有事实和需补充的测量。行号固定于 `5a11ba57`，代码移动后按函数和事件名查找。

| 源码入口 | 已有事实与建议补点 |
|---|---|
| [draft-store.ts:402](../../../apps/desktop/src/features/thread/draft-store.ts#L402) · promoteDraft | 首发调用 launch。先记本次发送动作，按原命令记录回执或回执未知。 |
| [routers.ts:198](../../../apps/server/src/transport/http/routers.ts#L198) → [launch-thread.ts:6](../../../apps/server/src/runtime/launch-thread.ts#L6) | 先查原回执，再按需建隔离工作树、准备环境、领取附件、提交受理。分开记准备耗时与受理结果。 |
| [runtime-store.ts:17,62](../../../apps/server/src/persistence/runtime/runtime-store.ts#L17) | scope + commandId 查回执，接到 threadId、inputId 与可空 runId。命令重放不算新运行。 |
| [runtime-host.ts:419](../../../apps/server/src/runtime/runtime-host.ts#L419) → [queue-store.ts:133](../../../apps/server/src/persistence/runtime/queue-store.ts#L133) | 已建运行可直接领取；纯排队输入需再次预检。预检失败显示暂停原因，不能归为模型故障。 |
| [run-dispatch.ts:44,118,168](../../../apps/server/src/runtime/run-dispatch.ts#L44) | 准备会话、持久化派发意图、调用 startTurn。分别计时，保留 attemptId 和可用的原生回合标识。 |
| [attempt-events.ts:36,63,87](../../../apps/server/src/runtime/attempt-events.ts#L36) → [attempt-state.ts:93,114](../../../apps/server/src/runtime/attempt-state.ts#L93) | 标记首个活动、首段正文、工具与审批边界。结算会补齐未结束的时间线项，须在补齐前记录真实来源。 |
| [execution-store.ts:48,159,163](../../../apps/server/src/persistence/runtime/execution-store.ts#L48) | 运行结算、用量更新和时间线条目是不同事实。用量按尝试更新，不能把每次快照都相加。 |
| [live-stream-hub.ts:86](../../../apps/server/src/runtime/live-stream-hub.ts#L86) 与 [http-server.ts:109](../../../apps/server/src/transport/http/http-server.ts#L109) | 流式内容和可补发的持久事件分开走。记录连接代次、缺口、补发量与重读原因。 |
| [use-thread-stream.ts:116,150](../../../apps/desktop/src/features/thread/use-thread-stream.ts#L116) → [conversation-stream.tsx:266](../../../apps/desktop/src/features/thread/conversation-stream.tsx#L266) | 合并快照与增量，再选出回答行。区分收到、提交渲染、前台进入可视区。不能据此断言用户已读。 |

### 另外三条入口不能漏

- **续聊**：[use-conversation-controller.ts:370](../../../apps/desktop/src/features/thread/use-conversation-controller.ts#L370) → [routers.ts:218](../../../apps/server/src/transport/http/routers.ts#L218) → [send-message.ts:44](../../../apps/server/src/runtime/send-message.ts#L44)。插话关联目标运行，排队先保留输入。
- **重试**：[use-turn-retry.ts:32–61](../../../apps/desktop/src/features/thread/use-turn-retry.ts#L32)。主动重试生成新命令。上次重试丢了回执时，复用冻结命令。两次网络请求不一定是两次执行。
- **成员追问**：[managed-conversation.tsx:482](../../../apps/desktop/src/components/workbench/managed-conversation.tsx#L482) → [routers.ts:231](../../../apps/server/src/transport/http/routers.ts#L231) → sendFollowUp。成员插话可能共用一次原生执行，结算后又有独立运行记录。

## 关联与回放

| 关联键 | 能回答什么 | 注意事项 |
|---|---|---|
| scope + commandId | 这次命令受理了吗？ | 建议为每次网络发送另记本地序号。预检被拒也要能查，不能要求已有 runId。 |
| threadId + inputId | 它在排队、插话，还是已经派发？ | 续跑按来源运行关联；系统通知不计入用户发送数。 |
| runId 与 attemptId | 实际调用过多少次执行器？ | 原生回合按执行器实例与会话限定。共享尝试只计一次。 |
| attemptId + 类型 + 调用或请求 ID | 哪个工具、哪位成员在等人？ | 只有来源能证明归属时才用此键；否则保留运行级锚点。 |
| delegationId | 谁派出、交付给谁、是否已消费？ | 连接父运行、子运行、通知输入和消费运行，不能只看子线程 ID。 |

**现有事件有一个关键限制。** [thread-events.ts:20–35](../../../apps/server/src/persistence/runtime/thread-events.ts#L20) 的时间线条目有 runId，但只有 attemptUpdated 直接填写顶层 attemptId。若同一运行有多个候选尝试，不能按最后一次尝试推定归属。新测量在 Host 仍持有活动尝试时绑定 ID，旧数据只显示能证明的粒度。

**成员回流。** 看 [delegation-store.ts:163,275,303,568](../../../apps/server/src/persistence/runtime/delegation-store.ts#L163) 与 [execution-store.ts:48–58](../../../apps/server/src/persistence/runtime/execution-store.ts#L48)。成员交付后，通知入队、父级读取和父级消费分别有证据。父运行读完后失败仍未消费。采用成果要另有明确决定。异步回流可用 [Span Link](https://opentelemetry.io/docs/concepts/signals/traces/#span-links) 表达，无需把跨轮工作强塞进同一棵树。

**实时和历史共用一种读法。** [thread-read-store.ts:167,218](../../../apps/server/src/persistence/runtime/thread-read-store.ts#L167) 取时间线和同一快照游标。每个线程分别从 throughSeq 补读；倒挂、缺口或超过 500 条时按现有协议重读。原生历史按当前权限取回。恢复时只重建视图，不触发工具或派发。

## 驱动用量不能用一个加法公式

| 驱动入口 | 当前读到的数据 | 展示与聚合规则 |
|---|---|---|
| [Codex](../../../apps/server/src/providers/codex/_internal/notifications.ts#L98) | 终态取回合起止。[用量](../../../apps/server/src/providers/codex/_internal/notifications.ts#L147)取最近样本，输入已含缓存读取 | 标为部分数据，不重复加缓存，不称完整轮次总量。 |
| [Pi](../../../apps/server/src/providers/pi/turn.ts#L23) | 同会话前后差值；输入含缓存写入，读取单列 | 仅使用合法非负差值。没有有效费用时保留未知。 |
| [ACP](../../../apps/server/src/providers/acp/turn.ts#L163) | 在一次执行中累计已返回的响应使用量 | 按已报告范围展示。不把总量拆成虚构的模型调用。 |

按尝试和来源去重，不按页面刷新或派生运行数累加。新指标复用 [usageSummary](../../../apps/server/src/persistence/runtime/thread-read-store.ts#L232) 的已有口径；若需要更细数据，另列覆盖率与分母。未报告的用量不是零。
