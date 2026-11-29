---
type: dev-plan
issue: 76
milestone: M1.3
track: foundation
code_status: merged
verify_status: verified
prs: [86]
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 跨端契约、Provider 抽象、SSE 实时流与桌面交互演进
status: archived
---

# #76 统一 Provider 权限裁决、人机审批回路、SSE 实时对话流与宿主指令注入抽象

所属 [Issue #76](https://github.com/cacayue/workloom/issues/76)。实施基线：`milestone/m1.3`（`19cf354d`）。架构依据：[ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md)、[ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md)、[ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 与 [02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)。

**目标**：按 `P0 → P1` 共 6 张可独立验证的垂直切片（`#77`–`#82`），构建面向 Codex、未来 Pi 及 ACP 驱动共享的通用抽象模型：先打通人机审批卡片与权限动态切换（P0：`#77` → `#78`），再补齐可信 `<runtime_info>` 指令注入、单向 SSE 实时对话流（工作计时、思考链路、语义化工具调用）与 MCP 通知（P1：`#79`、`#80` → `#81`、`#82`）。Pi 驱动实际接入已剥离为后续独立 Feature，草稿见 [pi-driver-draft.md](../../../work-items/issue-76/pi-driver-draft.md)。

### 关联子 Issue 与执行波次

| 波次 | 子 Issue | 切片 | 阻塞依赖 |
| --- | --- | --- | --- |
| Wave 1 | [#77](https://github.com/cacayue/workloom/issues/77) | T1 (P0-A) · 人机审批与结构化提问端到端闭环 | None |
| Wave 2（并行） | [#78](https://github.com/cacayue/workloom/issues/78) | T2 (P0-B) · 统一权限策略裁决、全局权限记忆与 Composer 权限切换 | `#77` |
| Wave 2（并行） | [#80](https://github.com/cacayue/workloom/issues/80) | T4 (P1-B) · 单向 SSE 实时对话流基座、工作计时与流式正文 | `#77` |
| Wave 3（并行） | [#79](https://github.com/cacayue/workloom/issues/79) | T3 (P1-A) · 可信宿主指令通道与 `<runtime_info>` 注入 | `#78` |
| Wave 3（并行） | [#81](https://github.com/cacayue/workloom/issues/81) | T5 (P1-C) · 思考链路（`正在思考`）与系统通知（MCP 启动告警） | `#80` |
| Wave 3（并行） | [#82](https://github.com/cacayue/workloom/issues/82) | T6 (P1-D) · 语义化工具调用归一化与时间线展示 | `#80` |

## 1. 所有权与核心不变量

| 状态 / 职责 | 唯一所有者 | 不变量 |
| --- | --- | --- |
| 全局权限偏好记忆（默认 `auto`） | 桌面端 [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts) | 持久化在 `localStorage`（`lastRuntimeMode`），新草稿与无项目会话直接沿用；切入只读工作树槽位时仅做显示钳制，不覆盖用户的全局偏好。 |
| 有效执行策略裁决 | 服务端 `apps/server/src/runtime/policy-resolver.ts` | 唯一裁决点：`requested ∩ providerCaps ∩ (slot.readonly ? read-only : ∞)`；省略 `policy` 的旧 API 保守回退 `read-only`；越权或不支持一律拒绝（`Runtime:PolicyNotAllowed`），绝不静默降级或提权。 |
| 对话内容事实源 | Provider 原生会话 | 遵守 [ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md)：SQLite 不镜像聊天主库；刷新或断连通过 SQLite 协调态 + 原生历史回读恢复，不重发回合。 |
| 高频实时运行态（计时 / 思考 / 工具 / 正文） | 服务端内存 `LiveStreamHub` + 单向 SSE | 高频 delta 不逐 token 写 SQLite；按 `threadId` 聚合与 50ms 合并推送，Turn 终结后自动清理内存缓冲。 |
| 宿主运行时指令（`<runtime_info>`） | [packages/provider-core](../../../../packages/provider-core/src/session/session-types.ts) + 各 Adapter | `provider-core` 纯函数构造最小真实集；Adapter 走各自可信协议通道（Codex `additionalContext` / Pi `systemPrompt` hook），绝不拼入用户 `prompt`。 |

## 2. 分期施工蓝图

### P0 · 权限闭环 + 人机审批 / 提问 UI

1. **契约层（`packages/contracts`）**
   - [provider-policy.ts](../../../../packages/contracts/src/provider/provider-policy.ts)：新增 `RuntimePolicyEnforcement = "native" | "client-boundary"` 与纯函数 `allowedRuntimeModes(supported, ceiling)`。
   - [server-provider.ts](../../../../packages/contracts/src/provider/server-provider.ts)：`ServerProvider` 增加 `runtimePolicyEnforcement`。
   - [send-command.ts](../../../../packages/contracts/src/runtime/send-command.ts) 与 [thread-contract.ts](../../../../packages/contracts/src/runtime/thread-contract.ts)：
     - `launch` 与 `send` 共用可选 `policy: { runtimeMode?, interactionMode? }`（严格遵循 [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)：用 `.exactOptional()`，禁止 `.default()` / `.transform()`）；
     - 新增 `threadsContract.respondRequest`（`POST /api/threads/:threadId/requests/:requestId/respond`）及 `respondRuntimeRequestBodySchema`（`approval` 与 `user_input` 判别联合）。
2. **服务端策略裁决与审批路由（`apps/server`）**
   - [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts)：`CODEX_CAPABILITIES.supportedRuntimeModes` 收口为 4 个有真实差异档位 `["read-only", "approval-required", "auto", "full-access"]`（移除与 `auto` 底层完全重叠的 `auto-accept-edits`）；[codex-driver.ts](../../../../apps/server/src/providers/codex/codex-driver.ts) 声明 `runtimePolicyEnforcement: "native"`。
   - 新增 `apps/server/src/runtime/policy-resolver.ts`，并在 [provider-registry.ts](../../../../apps/server/src/providers/provider-registry.ts)、[runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts)、[send-message.ts](../../../../apps/server/src/runtime/send-message.ts)、[launch-thread.ts](../../../../apps/server/src/runtime/launch-thread.ts) 统一接入，彻底消除硬编码 `THREAD_RUNTIME_MODE`。
   - 更新 [send-message.ts](../../../../apps/server/src/runtime/send-message.ts) 与 [launch-thread.ts](../../../../apps/server/src/runtime/launch-thread.ts) 的 `fingerprintCommand`，将显式请求的 `policy.runtimeMode / interactionMode` 纳入幂等载荷指纹。
   - 在 [run-executor.ts](../../../../apps/server/src/runtime/run-executor.ts)、[runtime-host.ts](../../../../apps/server/src/runtime/runtime-host.ts) 与 [routers.ts](../../../../apps/server/src/transport/http/routers.ts) 打通 `respondToRuntimeRequest`，并在存在未决请求时拒绝新发送（`Runtime:PendingRequestBlocksAction`）。
   - 保留 [session-manager.ts](../../../../apps/server/src/runtime/session-manager.ts) 既有策略变化重开 session 并 `resumeThread` 的行为，验证切权后保留原对话身份。
3. **桌面端权限选择器与内联审批卡片（`apps/desktop`）**
   - [draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts)：持久化全局 `lastRuntimeMode`（初始 `"auto"`）；`launch` 与 `send` 显式携带所选权限。
   - [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx) 与 [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)：替换静态 `{readOnly && <span>只读</span>}` 为能力交集驱动的权限弹出选择器；只读工作树槽位锁定为只读并展示原因；运行中或存在未决请求时禁用切换。
   - 新增 `apps/desktop/src/features/thread/runtime-request-card.tsx`：在对话流尾部（Composer 正上方）内联渲染 `approval`（允许本次 / 本会话允许 / 拒绝 / 取消）与 `user_input` 提问表单卡片。

### P1 · SSE 实时对话流 + 标准化活动模型 + `<runtime_info>` 指令注入 + MCP 通知

1. **共享抽象（`packages/provider-core` 与 `packages/contracts`）**
   - 新增 `packages/provider-core/src/session/runtime-instructions.ts`：定义 `HostInstructionBlock` 与纯函数 `buildRuntimeInfoBlock()`（仅输出 Workloom 宿主、Harness、模型名/slug、推理档位、有效权限模式）。
   - 扩展 [session-types.ts](../../../../packages/provider-core/src/session/session-types.ts) 与 [events.ts](../../../../packages/provider-core/src/session/events.ts)：
     - `ProviderTurnInput` 增加 `hostInstructions?: readonly HostInstructionBlock[]`；
     - 新增 `ProviderSessionReasoning`、`ProviderSessionNotice`、`ToolActionKind`（`read | edit | command | search | web | mcp | other`），扩充 `ProviderSessionToolCall`（`actionKind / title / target / detail`）并同步到 `ProviderThreadSnapshot` 与 [thread-read.ts](../../../../packages/contracts/src/runtime/thread-read.ts)；
     - `ProviderSessionEvent` 新增 `reasoning.updated` 与 `session.notice`。
   - 新增 `packages/provider-core/src/session/tool-normalizer.ts`：统一归类 Codex / Pi 的原生工具调用。
2. **Codex 协议与事件补齐（`apps/server/src/providers/codex`）**
   - [protocol.ts](../../../../apps/server/src/providers/codex/protocol.ts)：为 `turn/start` 请求扩展可选 `additionalContext`（对齐本机 `codex-cli 0.172.0` 线协议），[codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts) 将 `hostInstructions` 映射为 `{ [key]: { kind: "application", value: text } }`，遇到旧版不支持时兜底 `thread/start.developerInstructions`。
   - [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts)：订阅 `item/reasoning/*` 发射 `reasoning.updated`；完善 `mapItemToToolCall` 经 `tool-normalizer` 归一化；订阅 `mcpServer/startupStatus/updated` 发射 `session.notice`（绝不错误终结 Turn）。
3. **服务端 SSE 内存热投影（`apps/server/src/runtime` & `transport/http`）**
   - 新增 `apps/server/src/runtime/live-stream-hub.ts`：维护按 `threadId` 索引的内存热态（活跃 `runId / startedAt / phase`、流式思考/正文/工具/未决请求/通知），带 50ms 文本合并节流，在 Turn 终结时释放缓冲。
   - [http-server.ts](../../../../apps/server/src/transport/http/http-server.ts)：开放 `GET /api/threads/:threadId/stream`（`text/event-stream`），连接即发当前活跃 `live.snapshot`，随后推送增量事件与心跳；绑定请求 `AbortSignal` 及时清理订阅（遵守 [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md) 请求取消作用域）。
4. **桌面端实时时间线 UI（`apps/desktop`）**
   - 新增 SSE 订阅 hook，连接打开的活跃线程流并在断线重连后触发既有 `snapshot + afterSeq` 对账。
   - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)：
     - **实时工作时间**：运行中每秒刷新 `已工作 X 秒` + 当前阶段（准备 / 思考 / 调用工具 / 回复），结束后收口为可折叠 `Worked for Xs · 已完成`；
     - **思考链路**：渲染脑图标 + `正在思考` 单行预览，支持展开完整思考过程；
     - **语义化工具调用行**：按 `actionKind` 统一渲染图标与动作（`👁 已读取 path`、`✏️ 已编辑`、`>_ 执行`、`🔍 搜索`），支持展开命令输出/diff 及连续工具折叠组；
     - **系统通知条**：内联渲染 `session.notice`（如 MCP 启动失败警告）。

### 后续独立 Feature（不在 `#76` 验收范围）

- **Pi 驱动接入（`pi --mode rpc`）**：已从本单剥离为后续独立 Feature，待 `#77`–`#82` 抽象边界稳定后推进；未决讨论项与初步映射见 [pi-driver-draft.md](../../../work-items/issue-76/pi-driver-draft.md)。

## 3. 实施顺序、验证与回退边界

| 阶段 | 改动面 | 验证命令与验收口径 | 回退条件 |
| --- | --- | --- | --- |
| **Step 0 · 文档落盘** | `ADR 0010`、`PLAN.md`、`pi-driver-draft.md` 及索引 | `pnpm run check:fast`（文档链接与格式核对） | 无代码改动，直接 `git revert` 即可 |
| **Step 1 · T1 (`#77`) 审批闭环** | `contracts` → `server` → `desktop` | `pnpm run check && pnpm test` + 隔离 Host / 桌面实测：审批与提问卡片响应正常，未决期间锁发送 | 独立路由与组件，未放开权限前不影响既有只读对话 |
| **Step 2 · T2 (`#78`) 权限切换 ∥ T4 (`#80`) SSE 基座** | T2：`contracts`/`server`/`composer`；T4：`LiveStreamHub`/`http-server`/`conversation-stream` | `pnpm run check && pnpm test` + 实机验证：全局记忆默认 `auto`、只读槽位 409 拒绝、实时 `已工作 X 秒` 与打字机流、刷新不重发 | 审批回路未通禁放写权限；SSE 不可用时前端退回既有轮询 |
| **Step 3 · T3 (`#79`) 指令 ∥ T5 (`#81`) 思考/MCP ∥ T6 (`#82`) 工具调用** | `provider-core` → `codex` → `runtime` → `desktop` | `pnpm run check && pnpm test` + 实机验证：询问模型准确报出且不污染历史、思考链路/语义化工具行/MCP 告警可见 | 若旧版 Codex 拒绝 `additionalContext`，Adapter 自动回退 `developerInstructions` |

**Test Selection**：默认遵守 [4A 边界](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md) 与 [测试编写边界](../../../handbook/standards/engineering-and-writing.md#测试编写边界)——只运行既有验证套件并如实报告；如需为 `PolicyResolver`、`tool-normalizer`、`LiveStreamHub` 或新协议补充单测，须在对应实施切片中单独取得 4B 写测试授权。

## 4. 坐标与证据

- 架构决策：[ADR 0010](../../../decisions/0010-provider-policy-live-stream-and-host-instructions.md)
- 既有约束：[ADR 0007](../../../decisions/0007-knowledge-and-native-session-ownership.md) · [ADR 0008](../../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) · [ADR 0009](../../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)
- 本地参考实现：`Reference/agent-runtimes/t3code`（`packages/provider-core`、`packages/provider-pi`、`packages/contracts/src/orchestrationV2.ts`、`packages/effect-codex-app-server/src/client.ts`、`apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts`）
- 本仓受影响关键入口：[provider-policy.ts](../../../../packages/contracts/src/provider/provider-policy.ts) · [send-command.ts](../../../../packages/contracts/src/runtime/send-command.ts) · [session-types.ts](../../../../packages/provider-core/src/session/session-types.ts) · [events.ts](../../../../packages/provider-core/src/session/events.ts) · [provider-registry.ts](../../../../apps/server/src/providers/provider-registry.ts) · [codex-adapter.ts](../../../../apps/server/src/providers/codex/codex-adapter.ts) · [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx) · [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)
