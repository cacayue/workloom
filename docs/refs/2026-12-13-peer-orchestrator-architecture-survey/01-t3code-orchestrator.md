---
title: T3 Code：把委派建模为有父节点的线程
status: distilled
non_normative: true
source: "Reference/agent-runtimes/ · t3code@66cc44d75b (2026-12-13)"
domains: [orchestration, runtime]
open_questions: ["各部署是否另设全局委派并发上限？"]
adopted_by: []
---

# T3 Code：把委派建模为有父节点的线程

以下路径相对 `Reference/agent-runtimes/t3code/`。服务端简写：`S = apps/server/src`，`V = S/orchestration-v2`。只讨论应用托管的 `delegate_task`；驱动原生子代理不自动获得相同的交付语义。

## 入口：工具调用变成线程命令

`S/mcp/toolkits/orchestrator/handlers.ts` 的 `delegate_task` 进入 `S/mcp/OrchestratorMcpService.ts` 的 `delegateTask`。本地分支先用 `loadThreadCaller` 取得父线程，要求活跃 Run（或后台子代理运行）、根节点及匹配的 provider 实例；本地不能换项目。客户端请求号参与 `stableCommandId`，重试先查 `hasReceipt`。指定远程环境则走 `remoteDelegation.delegate`，不能套用本地工作树结论。

本地写入走 `delegated_task.request`，由 `V/Orchestrator.ts` 的同名命令分支处理，再由 `threadLaunch.prepareRun` 准备执行。UI 操作的是同一线程及投影，不另起一套 worker 进程管理器。`V/ProviderRuntimeRecoveryService.ts` 的 `isAppOwnedDelegation` 解释了为何恢复时必须区分应用子线程和 provider 自己的后台工作。

## 挂载、发现和调用是三个检查点

1. **会话准备。** `V/ProviderSessionManager.ts` 的 `prepareMcpSession` 按线程加锁；`configureMcp === false` 清除会话，否则基础能力包含 `orchestration`。复用前重新解析凭据，核对线程、实例、子代理身份与能力；工具设置可重读。不是每次用户提到委派才启动服务器。
2. **列表。** `S/mcp/McpHttpServer.ts` 的 `layerDeferredListing` 只处理 `tools/list`。普通客户端列业务工具；`S/mcp/McpToolExposure.ts` 的 `DIRECT_TOOLS` 保留 orchestrator_capabilities、delegate_task、task_status、tool_search。`deferred` 搜索后扩表，`deferred-proxy` 另保留 `tool_call`，通过代理调用而不扩表。不能假设取消工具必在首屏。
3. **执行。** `S/mcp/McpToolAccess.ts` 的 `actsAsCaller` 与上面的父运行校验才限制调用。隐藏 schema 不撤销调用权；反过来，发现了工具也不代表当前运行可派发。

| 驱动 | 实际接入点 |
| --- | --- |
| Codex / Claude | `V/Adapters/CodexAdapterV2.ts` 的 `readMcpSession`、`config.mcp_servers` 将线程配置带进启动；`V/Adapters/ClaudeAdapterV2.ts` 用 `queryRuntime.setMcpServers` 设置 SDK 查询的服务器，另有 `answerApprovalRequests`。 |
| Pi | `packages/provider-pi/src/server/mcpExtensionSource.ts` 的 `directTools`、`registerTools`、`pi.registerTool` 在扩展侧注册；还会探测内建搜索。不能按通用 ACP 推断。 |
| ACP | `packages/provider-acp/src/server/adapter.ts` 的 `mcpToolExposureMode` 和 `acpMcpContext` 按 flavor 选普通、动态或代理模式。`packages/provider-core/src/server/orchestrationInstructions.ts` 的 `t3AcpPromptWithInstructions` 在模式、MCP、设备、暴露状态未变时不重复注入，斜杠指令保持开头。 |

固定代理列表和减少重复指令有利于减少前缀变化；动态扩表仍改变工具集合。源码没有给出缓存命中率保证。

## 结算：按子运行判定，再安排父线程接收

- `OrchestratorMcpService.delegateTask` 将异步唤醒设为 `always`，等待模式为 `settled_only`，`MAX_WAIT_TIMEOUT_MS` 为 45 秒。超时保留句柄；`taskStatus` 读取状态。等待预算不是任务寿命。该入口未见统一的固定派生深度或并发数，不能用列表条数代替。
- `V/Orchestrator.ts` 的 `delegatedTaskResultRun`、`delegatedTaskReportRuns` 按任务筛选运行及报告，等待相关后台工作和 `childAwaitsRestartContinuation`。`subagent_result` 按来源、目标及运行检查已有传输；`offerDelegatedCompletionDelivery` 与 `acceptDelegatedCompletionDelivery` 分开处理投递和确认。`V/ProviderRuntimeRecoveryService.ts` 保留委派行，由子线程独立恢复、结算。
- `OrchestratorMcpService.cancelTask` 检查可停止范围。`V/Orchestrator.ts:16007` 的 `cancelCoversRun` 命中，或投递已废弃且对应 provider 回合确被中断时，迟到的 `completed` 改判 `interrupted`；空闲时的停止标记不能覆盖任意后续回合。

## 权限和用户可见性

`S/mcp/delegatedTaskModes.ts` 的 `resolveRuntimeMode` 拒绝超过父级的权限；继承值在目标不支持时可向下收窄，显式不支持则报错。`approval-required` 是审批策略。`delegateTask` 的 `isolation: worktree` 从父提交准备独立检出并检查基线可用性；共享路径没有这层分离。两者都不能证明禁写。

用户在对话中提出任务，模型是否调用工具才决定是否派发（`packages/provider-core/src/server/orchestrationInstructions.ts` 的 `T3_CODE_ORCHESTRATION_INSTRUCTIONS`）。`apps/web/src/components/chat/TimelineWorkEntryRow.tsx` 传递 `item.source.taskIds` 对应的任务列表，`apps/web/src/components/ChatView.tsx` 的 `resolveThreadOpenRoute` 支持进入关联线程查看过程。`V/DelegatedTaskQuestionReactor.ts` 区分仍在工作与必须回答的提问，结束后撤销无效唤醒。移动端 `apps/mobile/src/features/threads/SubagentStopButton.tsx` 的 `stop` 区分 `interruptTurn` 和 `stopWorkflow`；不要把 UI 停止和 MCP 取消当成同一个 RPC。
