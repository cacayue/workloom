# M1.10 执行事实目录

[观察契约](11-observability.md) · [数据与恢复](../plans/2026-12-17-conversation-observability/02-recording.md)

[主库基线](../../apps/server/src/persistence/host-state-db.ts)看 `HOST_STATE_BASELINE_USER_VERSION` 和[迁移链](../../apps/server/drizzle/)。[表结构](../../apps/server/src/persistence/runtime/schema.ts)只证明字段存在，不保证所有驱动填充。主库事实按业务生命周期保存，同步流允许裁剪，诊断库只保存限期测量，不参与业务恢复。

| 事实与负责人 | 当前记录及关联依据 | 读取限制与缺口 |
|---|---|---|
| 命令受理 · Host | command_receipts 的 scope、commandId、载荷指纹、输入及可空运行引用 | 回执不代表实际执行；无 Run 的拒绝以操作测量查 |
| 输入与插话 · Runtime | thread_inputs 的来源、模式、目标、状态、位置、配置与引用；runs.inputId 关联启动输入 | 当前状态不等于投递历史；验证未知、恢复与顺序 |
| 续跑与重试 · Runtime | [续跑来源](../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)在 continuationJson；显式重试另建输入，retryOfInputId 指向同线程原输入 | 逐入口核实重试来源，缺失不连边 |
| 运行 · Runtime | runs 的创建、起止、状态、等待、首上下文、结果与错误 | 当前等待不代表历次区间；预检、排队原因另查限期测量 |
| 派发 · Provider 适配 | attempts 的派发裁决、原生身份、终态观察、失联、取消、可选 usage | 原生结束与 Host 结算分列；缺用量不填零 |
| 工具与审批 · Runtime | [时间线写入](../../apps/server/src/persistence/runtime/execution-store.ts) `recordTimelineItem` 按 Run、kind、refId 归并，条目落同步流 | 核对真实结束与结算补齐；诊断区间限期保留 |
| 接续与压缩 · Runtime | [历史读取](../../apps/server/src/persistence/runtime/thread-history.ts) `readRounds` 读取 continuity_anchors 和 continuity_facts，[接续选择](../../apps/server/src/runtime/context-continuity.ts) `buildContinuityPlan` 读取压缩依据 | 按尝试保留覆盖位置、实际选入的输入和有效断点；确认投递单独查 attempts |
| 委派 · Orchestrator | delegations 绑定父 Run、成员线程、成员 Run 与 Attempt；追问另建委派记录，沿用成员线程 | 按当时的结果身份查，不能用最新绑定替代历史 |
| 通知 · Orchestrator | notifiedInputId 与批次输入；[旧版移交撤出](https://github.com/cacayue/workloom/blob/39d739a3/apps/server/src/persistence/runtime/responsibility-store.ts#L624)清除关联并重组有效批次 | delegation_history 按成员保留入队时间、领取运行、退出原因和时间 |
| 读取与消费 · Orchestrator | [读取更新](../../apps/server/src/persistence/runtime/delegation-store.ts) `readDelegationResult` 在写事务中保留首次读取时间，未消费时更新读者；同请求重放去重，不同请求逐次记录；消费另记 Run 和时间 | [逐次历史](../../apps/server/src/persistence/runtime/delegation-history.ts) 的 `recordResultAction` 按当时绑定分列 read、consume；升级前缺失返回 unknown_before_upgrade |
| 成果处置 · Orchestrator | [委派审计](../../apps/server/src/persistence/runtime/delegation-store.ts) `result_disposition` 记录原委派的显式处置 | 复用原处置，不由消费推断采用或签字 |
| 旧版交接与看板核对 · Host | v17 将旧回执和非空看板核对记录归入只读 retired_receipts，移除三张责任表与 checked_through | 仅作离线历史证据，不授予执行权限，不用于恢复当前责任人或决定 |
| 同步 · Host | [thread_events](../../apps/server/src/persistence/runtime/thread-events.ts) `appendThreadEvent` 事务内追加线程局部序号，thread_clocks 保留裁剪后的水位 | 只作增量与有限回放，裁剪后不可视为完整审计 |
| 用户等待 · Desktop | 业务创建时间无法证明点击和可见时间 | [桌面侧](../../apps/desktop/src/features/thread/DOCUMENTATION.md#怎样核对一次发送的桌面耗时)分测准备、发送、回执、同步、可见 |
| 请求正文 · 业务边界 | 现有输入与结果不是完整模型报文 | 禁止事后拼装成报文；监控不另存正文 |

新增事实先指定所有者、身份、版本、时钟、保留类别和缺失语义。新视图可由已有事实计算时，只改投影。不可见的模型内部步骤不列为采集承诺。
