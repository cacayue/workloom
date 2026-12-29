---
title: Orca：用运行时账本协调聊天和终端
status: distilled
non_normative: true
source: "Reference/agent-runtimes/ · orca@e6006fc074e (2026-12-13)"
domains: [orchestration, runtime]
open_questions: ["不同宿主是否另有限制同时启动 worker 的配额？"]
adopted_by: []
---

# Orca：用运行时账本协调聊天和终端

路径相对 `Reference/agent-runtimes/orca/`；`R = src/main/runtime`，`W = R/rpc/methods/orchestration/worker`，`D = R/orchestration/db`。重点是受监督的 worker，不把一次性移交或 provider 内部子代理混进来。

## 工具从哪里来

`src/cli/skills/bundled-skill-guides.ts:262–264` 把交接与监督分开：交接只需送达任务和报告工作区、句柄；需要持续跟踪才建立 Task。`src/shared/orchestration/orchestration-rpc-contract.ts` 的 `ORCHESTRATION_SKILL_COMMAND_ARGS` 指向 `orca skills get orchestration --full`，`orchestrationSkillRecoveryData` 在契约不匹配时给出重新获取说明的命令。`src/renderer/src/components/settings/orchestration/OrchestrationSkillPromptDialog.tsx` 的 `copyCommand` 允许用户复制命令。

因此这里按需取的是**操作说明**，执行靠可用的 CLI 与运行时身份。没有依据把这条路径说成会话开启时挂载委派 MCP、动态刷新 `tools/list`，或据此承诺 Prompt Cache 命中。设置界面能复制说明也不赋予某个终端派工权。

## 谁能派给谁

1. `src/cli/orchestration/workers/worker-launch-handler.ts` 的 `ORCHESTRATION_WORKER_LAUNCH_HANDLER` 把 `orchestration worker-start` 转成 `orchestration.workerStart`。`W/start/admission/worker-start-authority.ts` 的 `resolveWorkerStartRun`、`assertHelperStartScope` 处理调用者、Run 绑定及助手范围。UI 和 CLI 共享运行时 RPC；下文的停止路径是可直接对照的例子。
2. `W/start/local-worker-start-dispatch.ts` 的 `createLocalWorkerStartDispatch` 传入 `runtime.getNestedWorkerMaxDepth()`。`D/dispatch-depth.ts` 的 `resolveChildDispatchDepth` 与 `D/dispatch-creator-evaluation.ts` 的 `childDepth` 取相关祖先深度最大值加一，超限拒绝。深度配置不能换算成同时运行数，在此路径未确认统一并发上限。
3. `D/orchestration-db.ts` 的 `OrchestrationDb` 管理数据库。Run 表示协作范围，Task 表示工作，Dispatch 表示某次分派；`D/dispatch-context/dispatch-context-store.ts` 的 `createDispatchContext` 写分派上下文，`src/cli/specs/orchestration-worker-specs.ts` 的 `ORCHESTRATION_WORKER_COMMAND_SPECS` 要求 `--retry-of` 指回失败分派并指定原任务。重试不自动继承工作区。

## 回传、停止和断线

- **送信。** `R/rpc/methods/orchestration/messaging/send-methods.ts` 和 `R/rpc/methods/orchestration/messaging/check-methods.ts` 分别处理发送和读取；`R/orchestration/mailbox/routing/runtime-mail-wake-admission.ts` 的 `RuntimeMailWakeAdmission` 单独判断唤醒。按 `src/cli/skills/bundled-skill-guides.ts:331`，普通信件可直接送入聊天，过大时仅提示读取；终端唤醒只注入取信提示，已在 `check --wait` 的调用直接收件。这是信箱加通知，不是逐字转录子终端。
- **结算。** `D/dispatch-context/worker-report-settlement.ts` 的 `settleWorkerReport` 在事务内调用 `settleWorkerReportInTransaction`，比较任务和分派状态，识别相同结算的重复报告，拒绝 `stale_dispatch`。收到一封消息不等于当前分派已完成。
- **停止。** `W/stop/structured-worker-dispatch-stop.ts` 的 `stopStructuredDispatch` 包含启动中取消的 `settleStopOfCancelledStart` 和无法确认的 `unknownReceipt`。`D/worker-dispatch/worker-terminal-recovery.ts` 的 `reconcileMissingWorkerTerminal` 对失联终端记录 `terminal_missing` 并处理任务中断，不能推断原进程必能重连。CLI 的 `reconcileWorkerStartTimeout`（`src/cli/orchestration/workers/worker-launch-handler.ts`）还把请求超时与确定启动失败分开。

## 驱动、权限和目录

`ORCHESTRATION_WORKER_COMMAND_SPECS` 给出 `--agent` 新启动或 `--terminal` 复用；可选当前、已有、`new-child`、`new-top-level` 工作树。`W/start/placement/folder-worktree-placement.ts` 的 `resolveExistingWorkerWorkspace` 与 `assertOrchestrationWorktreeCreationSupported` 分开处理已有目录和创建能力。新树可执行 setup，不能用作禁写证明。

同一命令契约允许 Claude、Codex 等指定模型，Pi 的 `provider/id` 及 effort 映射到 thinking，OpenCode 对既有工作树和执行宿主有额外限制。这里统一的是调度参数，不要求各驱动经 ACP 收到同一 MCP。`W/start/worker-chat-permission.ts` 的 `snapshotCoordinatorChatPermission` 对照保存值和实际运行档位，待获取时回到 `ask`；`orca orchestration approve` 还要求用户在执行机器开启协调者代批。询问、允许代批、文件系统只读是三个不同条件。

## 用户入口

在聊天或终端让协调者派工；`src/renderer/src/components/orchestration-crew/CrewRowMenu.tsx` 的 `mention`、`open` 用于引用已有成员或进入其聊天查看记录，并不新建分派。Bot 的 `src/renderer/src/components/bots/WorkerActivityRow.tsx` 提供 `WorkerActivityDetails`、`useWorkerStop`；`src/renderer/src/lib/stop-orchestration-worker.ts` 的 `stopOrchestrationWorker` 调 `orchestration.workerStop` 并解析助手回执，未知结果保留未确认状态。问题可用 `orchestration reply` 回应；权限请求走上述独立批准或拒绝路径。
