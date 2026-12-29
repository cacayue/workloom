# ADR 0010：统一 Provider 权限裁决、SSE 实时对话流、标准化活动模型与宿主指令注入边界

> 会话正文归属以 [ADR 0036](0036-conversation-records.md) 为准。以下保留历史决定。

日期：2026-11-29。所属任务：[Issue #76](https://github.com/cacayue/workloom/issues/76)。
状态：已接受的目标架构（策略裁决、Codex 宿主指令与 SSE 热流已落地；后续 ACP 接入仍属目标，见[实施计划](../plans/archive/2026-11-29-issue-76-provider-policy-live-stream/PLAN.md)）。

Codex 仅声明四档的历史决定已由 [ADR 0029](0029-codex-auto-review.md) 修订。

本决定不推翻 [ADR 0007](0007-knowledge-and-native-session-ownership.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md) 与 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)，在其既有边界之上细化面向多 Provider（Codex、Pi 及后续 ACP）的**策略裁决、人机审批回路、高频实时对话流分流、标准化活动项与可信宿主指令通道**，避免“直接透传原始文本”和“每接一个 Provider 在前端与编排层维护多套逻辑”。后续轻量时间线元数据投影、Turn 级配置热切与运行中默认 Steer 边界经 [ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md) 增补；Host 本地 MCP 知识工具边界、单次原生会话内稳定指令冻结与 `attempt` 诚实消费留痕经 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md) 增补；多 Agent 协作微内核的主对话权限直接透传放开（只读岗位收窄、不另设阻断性二次硬红线弹窗）与聚焦卡边界经 [ADR 0020](0020-workbench-step-orchestrator-and-interaction-boundaries.md) 增补。

## 决定与范围

1. **权限档位与单一服务端裁决（`PolicyResolver`）**
   - 契约继续保留 5 档 `RuntimeMode`（`read-only / approval-required / auto-accept-edits / auto / full-access`，见 [provider-policy.ts](../../packages/contracts/src/provider/provider-policy.ts)），以兼容不同执行器的真实语义差异；但每个 Provider 适配器只允许声明**真实可兑现且彼此无重叠**的档位（例如 Codex 去除与 `auto` 底层完全一致的 `auto-accept-edits`，仅声明 4 档；未来 Pi 仅声明 3 档 `approval-required / auto-accept-edits / full-access`）。
   - 在 `ServerProvider` 显式补充 `runtimePolicyEnforcement: "native" | "client-boundary"`，区分 OS 级原生沙箱（如 Codex）与宿主/扩展回调边界拦截（如 Pi），禁止将两类保护强度混为一谈。
   - 前端全局记住用户最近一次权限选择 `lastRuntimeMode`（初始默认 `auto`，适用于新草稿与无项目自由对话，不对无项目目录追加额外降级限制）；但当线程绑定了显式标记为只读的工作树槽位（`WorktreeSlot.readonly === true`）时，服务端单一裁决器强制上限为 `read-only`，任何超限请求（包括直调 HTTP）及不支持 `read-only` 的 Provider 实例（如 Pi）一律明确拒绝（`Runtime:PolicyNotAllowed`），不静默降级或提权。
   - HTTP `launch` / `send` 新增可选 `policy: { runtimeMode?, interactionMode? }` 并纳入幂等载荷指纹；旧无参调用省略 `policy` 时，服务端保守回退 `read-only`。
   - 切权限沿用 [session-manager.ts](../../apps/server/src/runtime/session-manager.ts) 的既有策略：在下一轮重开 session 并以原 `providerThreadId` 恢复对话，不就地改写运行中的回合。

2. **权限放开与人机协同回路（审批 / 结构化提问）强绑定**
   - 开放 `auto` / `approval-required` 权限前，必须同步打通 `pendingRequests` 的 HTTP 响应接口与桌面端内联审批/提问卡片（允许本次 / 本会话允许 / 拒绝 / 取消，以及问题表单提交），防止 Provider 等待审批时线程永久挂起。
   - 存在未决 `RuntimeRequest` 期间，禁止切换权限或发送普通新消息，避免会话重开导致原生待审批请求丢失。

3. **高频实时对话流走单向 SSE 内存热投影，不镜像聊天主库**
   - 严格承接 [ADR 0007](0007-knowledge-and-native-session-ownership.md) 与 [ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)：Provider 原生会话始终是对话正文事实源，SQLite 只持久化 `Thread / Run / Attempt` 协调记录、有效策略快照、待核对状态与低频游标事件（`thread_events`），**绝不逐 token 将流式输出写入 SQLite**。 按[ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)，`needsReconciliation` 硬锁与人工解除已全链路废除；未决 `pendingRequests` 与常规并发守卫继续有效。
   - 运行中的实时工作计时（`startedAt` + 阶段态）、思考链路 delta、语义化工具调用进度、流式正文、未决请求与系统通知（如 MCP 启动失败），通过服务端内存热投影器（`LiveStreamHub`）经单向 **SSE**（`GET /api/threads/:threadId/stream`）推送至订阅客户端；写命令（发送、取消、响应审批）继续走现有 oRPC HTTP。
   - 客户端断线重连或刷新页面后，通过现有 `snapshot + afterSeq` 与 Provider 原生历史回读对账，不重发执行命令。

4. **统一标准化对话活动模型（Canonical Activity Model）**
   - 在 `packages/provider-core` 统一定义跨 Provider 共享的活动语义：
     - **思考链路**：`ProviderSessionReasoning`（`reasoningId / text / streaming`）与 `reasoning.updated` 事件（Codex `item/reasoning/*` 与 Pi `thinking_start/delta/end` 同构映射）；
     - **语义化工具调用**：为 `ProviderSessionToolCall` 增加标准 `actionKind`（`read | edit | command | search | web | mcp | other`）、`title`、`target` 与结构化 `detail`（命令/输出/退出码/diff/增删行），经共享 `tool-normalizer` 纯函数归一，桌面端零 Provider 特判渲染（如 `已读取 path`、`已编辑`、`执行命令`）；
     - **系统通知**：新增 `session.notice` 事件承载 `mcpServer/startupStatus/updated` 等告警，与 `turn.terminal(failed)` 解耦，避免把单个 MCP 启动失败误判为回合失败。
   - 实时 SSE 流与原生历史回读（`ProviderThreadSnapshot`）产出同构类型，桌面端 `ConversationStream` 仅维护一套渲染路径。

5. **可信宿主指令通道（`<runtime_info>`）与用户正文隔离**
   - `ProviderTurnInput` 增加独立于 `prompt` 的结构化 `hostInstructions?: readonly HostInstructionBlock[]`，由 `provider-core` 纯函数 `buildRuntimeInfoBlock()` 构造**最小真实集**（宿主标识 Workloom、Harness、当前模型名/slug、当前推理档位、当前有效权限模式），严禁注入 Workloom 尚未实装的工具/PR/Browser/Subagent 指令。
   - 各 Adapter 负责选择经验证的可信通道投递：Codex 统一走 `turn/start.additionalContext`（`kind: "application"`，单块超过 4,000 UTF-8 字节按编号 key 拆分以避免被 Codex 按每条 1,000 token 静默截断；被服务端拒绝时直接向上报错中止本轮派发，不做 `developerInstructions` 回退、不启动无指令裸回合）；未来 Pi 走扩展 `systemPrompt` 钩子。严禁将宿主指令拼接到持久化用户消息 `prompt` 中。

## 真实备选对比

| 维度 | 备选 A：直接透传 + 每 Provider 分叉 UI/逻辑 | 备选 B：全量照搬 T3（25+ TurnItem + 双向 WS + 对话落库） | 选定方案（ADR 0010） |
| --- | --- | --- | --- |
| 多 Provider 扩展（Codex + Pi） | 接 Pi 需重写权限菜单、thinking 选项、工具图标与思考流 | 完整但引入多机、Workflow、Subagent 等大量当前无消费者复杂度 | 公共契约 + 能力交集 + 5 类核心活动项，接 Pi 零前端特判 |
| 数据一致性与存储成本 | 高频状态靠轮询丢过程细节 | 高频流落库导致 SQLite 锁竞争，且违背 ADR 0007 原生会话事实源 | 内存 SSE 热流 + SQLite 低频协调状态 + 原生历史回读，严守 ADR 0007 |
| 指令注入可信度 | 拼进用户 `prompt` 污染历史与幂等指纹，不注入则模型不知自身版本 | 完整但携带大量 T3 专属工具指令会诱导模型幻觉 | `HostInstructionBlock` 独立通道 + 最小真实集，无幻觉、不污染历史 |
| 权限安全与体验 | 仅改前端菜单会绕过只读槽位或因缺审批 UI 卡死 | 照搬 T3 默认 `full-access` 与 4 档模型会丢失 Workloom 只读契约 | 全局记忆默认 `auto` + 只读槽位服务端强拦 + P0 同步审批卡片 |

## 原因、代价与重议条件

- **原因**：现状 `provider-registry.ts` 硬编码 `read-only`、前端 `composer.tsx` 静态展示只读、`conversation-stream.tsx` 未渲染思考/工具/审批/实时计时、`codex-adapter.ts` 仅透传原始 `prompt` 且静默忽略 MCP 通知。若按单点修补而不先收口抽象边界，随后在 M1.3 接入 Pi 时将立刻产生双份状态机与前端特判。
- **代价**：
  - Codex `turn/start` 的 `additionalContext` 已经本地 `codex-cli 0.172.0` 实测确认线协议接受并校验 `kind`（`application` / `untrusted`），但上游生成的 JSON schema 暂未显式导出该字段，需在 [protocol.ts](../../apps/server/src/providers/codex/protocol.ts) 维护受控扩展；按 [#90 裁决 1](../plans/archive/legacy-work-items/issue-90/proposal.md) 与 [#117](https://github.com/cacayue/workloom/issues/117) 不再保留 `developerInstructions` 回退，若上游拒绝该字段则显式报错。
  - 引入内存态 SSE 热投影意味着 Host 重启瞬间正在进行的未落盘思考片段不会补放，依赖既有 `needsReconciliation` 与原生历史回读兜底。 此处的硬锁兜底已由[ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)的中断结算与恢复机制取代。
  - 放开可写权限必须连带交付 P0 审批卡片，首期工作量高于单纯改一个下拉菜单，但消除了运行时卡死风险。
- **重议条件**：
  - 若实测某些 Provider（如 Pi 或特定 ACP Agent）原生历史无法可靠回读思考链路或工具输出，且用户明确需要跨重启审阅历史工具详情，再在独立 ADR 中评估“受控只读展示缓存”的边界与清理策略（仍不改写 ADR 0007 的原生会话所有权）；
  - 若未来出现高频双向交互（除终端 PTY 外的通用对话双向控制）导致 HTTP + SSE 明显受限，再评估复用同一份 Zod 契约切换至 oRPC WebSocket Adapter。
