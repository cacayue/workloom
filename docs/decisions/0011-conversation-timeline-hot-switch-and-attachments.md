# ADR 0011：时间线轻量元数据投影、Turn 级配置热切与附件两阶段上传通道

> 会话正文归属以 [ADR 0036](0036-conversation-records.md) 为准。以下保留历史决定。

日期：2026-11-29。所属任务：[Issue #92](https://github.com/cacayue/workloom/issues/92)。
状态：已接受的目标架构（P0 切片已随 `#93`–`#95` 合入 `milestone/m1.3` 并验收归档，M1.4 支柱在 `M1.3` 收口后按独立里程碑拆票实施，见[实施计划](../plans/archive/2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md)）。

本决定不推翻 [ADR 0007](0007-knowledge-and-native-session-ownership.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) 与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)，在其既有边界上**修订与细化**三项跨 Provider 对话运行契约：时间线结构顺序的轻量持久化边界、Turn 级模型/推理配置热切与默认归一化、以及附件两阶段上传通道与运行中默认 Steer 边界。

## 决定与范围

1. **轻量时间线元数据投影（Amends ADR 0007 / ADR 0010）**
   - 严守 [ADR 0007](0007-knowledge-and-native-session-ownership.md)（Provider 原生会话持有对话正文事实源）与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)（高频流式 delta 走内存 SSE、绝不逐 token 写 SQLite）。
   - 为解决刷新页面后「思考 → 工具 → 思考 → 回复」多步穿插顺序丢失的问题，在 `host-state.db`（[schema.ts](../../apps/server/src/persistence/runtime/schema.ts)）增补轻量结构表 `run_timeline_items`，仅记录节点首次出现与终结边界的低频元数据：`run_id`、`seq`、`item_kind`（`reasoning | tool_call | request | assistant_message`）、`item_ref_id`、`started_at`、`finished_at`。后续按 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 并入 `thread_events` 线程级单一单调因果账本，运行中 `steer` / `queue` 受理亦统一归口至 `thread_inputs`。
   - **硬约束**：`run_timeline_items` 绝不保存任何消息正文、思考文本、命令输出或 diff 文本，绝不随流式 delta 写入；无元数据记录的旧历史回合由前端回退既有顺序兼容渲染。

2. **Turn 级配置热切、显式默认归一化与 Per-Model 记忆（Amends ADR 0010）**
   - 契约与运行时提供共享纯函数 `normalizeModelSelection`（[model.ts](../../packages/contracts/src/provider/model.ts) 与 [runtime-instructions.ts](../../packages/provider-core/src/session/runtime-instructions.ts)）：根据目标模型的 `optionDescriptors` 确定性补齐 `isDefault` / `currentValue` 默认值、剔除失效选项，并在 `launch`/`send` 入站与 `<runtime_info>` 构造前完成归一化。任何未手动点选推理档位的回合都必须显式向 Provider 传递有效 `effort` 并在 `<runtime_info>` 中如实反映。
   - 支持原地切换的 Provider（如 Codex）须将 `supportsModelSelection` 置为 `true` 并在 [codex-adapter.ts](../../apps/server/src/providers/codex/codex-adapter.ts) 实现 [ProviderSessionRuntime.applyModelSelection](../../packages/provider-core/src/session/session-runtime.ts)：当 `instanceId` 与 `policy` 不变、仅变更 `model` 或 `options`（如思考强度、Fast 开关）时，`planSelectionTransition` 返回 `apply-in-place`，经 [session-manager.ts](../../apps/server/src/runtime/session-manager.ts) 原地更新活跃配置并在下一轮 `turn/start` 生效，**禁止关闭并重启子进程**；仅当 `policy` 变更或切换 `instanceId` 时重开会话。
   - 桌面端按 `${instanceId}:${model}` 记住每个模型的选项集合，单选项修改走增量合并；相邻 `Run.firstContext.selection` 变化时在时间线展示最小差量分割线（如 `Low → High`、`ModelA → ModelB`），跨 `instanceId` 发送前与落盘后显式标注 `Context handoff`。
   - 运行中修改模型或思考强度**不隐式触发 Restart**，明确提示“下一回合生效”。

3. **附件两阶段上传通道与运行中默认 Steer 边界（Amends ADR 0009 / ADR 0010，供 M1.4 实施）**
   - 遵循 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) 异构通道分流原则：图片与大文本/文件附件不以 base64 内嵌进 JSON 命令体，而是先经独立 HTTP 二进制上传端点写入托管临时/会话资产区并返回 `attachmentId` 与内容摘要，再由 oRPC `launch`/`send` 仅携带 `attachments[]` 引用并将其摘要纳入幂等载荷指纹。
   - 运行中发送以 **Steer** 为默认语义，并在 [send-eligibility.ts](../../packages/contracts/src/runtime/send-eligibility.ts) 固化三条边界规则：
     1. 存在 `needsReconciliation` 或未决 `pendingRequests` 时始终具有最高阻塞优先级，必须先人工解除或响应请求； 按[ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)，`needsReconciliation` 硬锁与人工解除已全链路废除；未决 `pendingRequests` 与常规并发守卫继续有效。
     2. 仅在活跃运行且目标 Provider 声明 `supportsSteer: true`、且消息非会话控制命令（如 `/clear`、`/compact`）时，`Enter` 默认走 `Steer`，`Cmd/Ctrl+Enter` 强制入 `Queue`；
     3. 不支持 `Steer` 的 Provider 或 `/clear`、`/compact` 等控制命令自动回落入 `Queue` 并向用户明示队列状态。

## 真实备选对比

| 维度 | 备选 A：把完整消息/思考/工具正文落 SQLite | 备选 B：完全不落时间线顺序，全靠原生快照猜 | 选定方案（ADR 0011） |
| --- | --- | --- | --- |
| 原生事实源与写入压力 | 违背 ADR 0007，存在双写漂移与 SQLite 锁竞争 | 零写库但刷新后多段「思考↔工具」顺序错乱 | 仅落低频结构元数据（`run_timeline_items`），守住零正文、零逐 token 写库红线 |
| 切换思考强度体验 | 沿用 `reopen-session` 每次切档重启进程，延迟高且丢内存态 | — | 同 `policy` 走 `apply-in-place` 复用已有 [session-manager.ts](../../apps/server/src/runtime/session-manager.ts) 接缝，零重启 |
| 附件与大粘贴传输 | base64 塞进 JSON 命令体导致内存暴涨、幂等指纹失真 | 仅支持本地绝对路径，跨端/剪贴板粘贴不可用 | 两阶段上传 + `attachmentId` 引用摘要，复用 ADR 0009 异构通道边界 |

## 原因、代价与重议条件

- **原因**：现状 [codex-adapter.ts](../../apps/server/src/providers/codex/codex-adapter.ts) 将所有模型/选项变化都判为 `reopen-session` 且在 `startTurn` 冻结读取建连时的 `openInput.selection`；未点选档位时 `options` 为空导致 `effort` 与 `<runtime_info>` 漏传；桌面端时间线按类型分桶渲染导致刷新前后顺序漂移。若不在接入 Pi（`m1.3-pi-driver`）前收口上述契约，多驱动接入将复制这些底债。
- **代价**：
  - `host-state.db` 增加一张轻量元数据表及一次 Drizzle 迁移；`RunExecutor` 需在节点首现/终结时补一次轻量元数据写入。
  - M1.4 附件上传需配套孤儿附件清理策略（未绑定到任何 Run 的临时上传按 TTL 回收）。
- **重议条件**：
  - 若未来所有主流 Provider 原生 `thread/read` 均原生保证带稳定全局序号与精确起止时间的异构条目流，可评估简化 `run_timeline_items` 为纯只读回退表；
  - 若未来引入多机远端 Host 且需要断点续传超大视频附件，可在独立 ADR 中扩展上传通道为分片直传，但不改变 `launch`/`send` 仅传引用的契约。
