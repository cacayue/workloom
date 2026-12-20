import {
  CODEX_REASONING_OPTION_ID,
  delegationNotDispatchedSchema,
  delegationPermissions,
  delegationResultViewSchema,
  delegationSummarySchema,
  delegationTargetSchema,
  threadsContract, threadLiveStreamEventSchema, type DelegationMemberSummary, type DelegationStatus, type DelegationConsumptionState,
  type ThreadSnapshotWithHistory, type PendingRequest,
  type DelegationResultView,
  type DelegationSummary,
} from "@workloom/contracts";
import type { DelegationEvent } from "@/features/thread/delegation-inline-card";
import type { ComposerAgentCandidate, ComposerFileCandidate } from "@/features/thread/composer-trigger";

export const STORY_AGENTS: readonly ComposerAgentCandidate[] = [
  {
    id: "codex-main:gpt-5.3-codex",
    driver: "codex",
    instanceLabel: "Codex",
    modelLabel: "gpt-5.3-codex",
    optionLabel: "high",
    selection: delegationTargetSchema.parse({
      instanceId: "codex-main",
      model: "gpt-5.3-codex",
      options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }],
    }),
    availability: "ready",
  },
  {
    id: "pi-local:claude-sonnet-4-5",
    driver: "pi",
    instanceLabel: "Pi Local",
    modelLabel: "claude-sonnet-4-5",
    selection: delegationTargetSchema.parse({
      instanceId: "pi-local",
      model: "claude-sonnet-4-5",
    }),
    availability: "ready",
  },
  {
    id: "agy-pro:gemini-3-pro",
    driver: "antigravity",
    instanceLabel: "Antigravity",
    modelLabel: "gemini-3-pro",
    selection: delegationTargetSchema.parse({
      instanceId: "agy-pro",
      model: "gemini-3-pro",
    }),
    availability: "unavailable",
    unavailableReason: "mcp_unavailable",
  },
  {
    id: "pi-restricted:claude-sonnet-4-5",
    driver: "pi",
    instanceLabel: "Pi Limited",
    modelLabel: "claude-sonnet-4-5",
    selection: delegationTargetSchema.parse({
      instanceId: "pi-restricted",
      model: "claude-sonnet-4-5",
    }),
    availability: "unavailable",
    unavailableReason: "scope_not_enforceable",
  },
  {
    id: "codex-local:gpt-5.3-codex", driver: "codex", instanceLabel: "Codex Local", modelLabel: "gpt-5.3-codex",
    selection: delegationTargetSchema.parse({ instanceId: "codex-local", model: "gpt-5.3-codex" }),
    availability: "unavailable", unavailableReason: "provider_unready",
  },
];

export const STORY_FILES: readonly ComposerFileCandidate[] = [
  { path: "src/export/filename.ts", directory: "src/export" },
  { path: "src/export/columns.ts", directory: "src/export" },
  { path: "docs/export.md", directory: "docs" },
];

interface Sample {
  id: string;
  title: string;
  prompt: string;
  reply: string;
  status: DelegationStatus;
  consumption?: DelegationConsumptionState;
  diff?: string;
  request?: "approval" | "user_input";
  elapsed: number;
  observe?: boolean;
}

const extension: Sample = {
  id: "suffix", title: "保留导出文件扩展名", status: "completed", consumption: "consumed", elapsed: 42,
  prompt: "处理过长的订单文件名。截断主体时保留 .csv 扩展名，不要改日期逻辑。",
  reply: "已给扩展名预留 4 个字符。超长名称截断后仍以 .csv 结尾。",
  diff: "- return (name + ext).slice(0, limit);\n+ return name.slice(0, limit - ext.length) + ext;",
};
const date: Sample = {
  id: "date", title: "按门店时区生成日期", status: "completed", consumption: "awaiting_read", elapsed: 57,
  prompt: "只修改日期生成逻辑，使用门店时区。核对上海时间零点导出时的文件名。",
  reply: "日期已改用门店时区。上海零点导出的订单归入当天，不再落到前一天。",
  diff: "- const day = now.toISOString().slice(0, 10);\n+ const day = formatDate(now, store.timeZone);",
};
const review: Sample = {
  id: "review", title: "检查跨日与长文件名", status: "running", elapsed: 16,
  prompt: "分别核对两种边界条件，确认导出结果可以在表格软件中打开。",
  reply: "正在核对跨日样本和超长中文店名。",
};
const cases = {
  default: [extension, date, review],
  decisions: [
    { ...extension, status: "blocked", request: "user_input", reply: "需要确认是否将门店编号计入长度上限。" },
    { ...date, status: "blocked", request: "approval", reply: "需要运行跨日样本检查。" },
  ],
  lifecycle: [
    { ...review, status: "queued", title: "整理导出示例" },
    { ...date, consumption: "processing" },
    { ...extension, consumption: "interrupted_rereadable" },
  ],
  issues: [
    { ...extension, title: "核对导出结果与所有超长门店名称、特殊字符和重复分隔符的截断边界", observe: true,
      reply: "检查期间文件发生变化，请比对工作区后再采用结论。" },
    { ...date, status: "failed", reply: "连接执行者失败。" },
    { ...review, status: "cancelled", reply: "已停止核对。" },
  ],
  observe: [{ ...review, status: "completed", consumption: "consumed", observe: true, reply: "已核对跨日样本，日期符合门店时区。" }],
  empty: [],
} satisfies Record<string, Sample[]>;
export type DelegationScene = keyof typeof cases;

const filename = "src/export/filename.ts";
const parentRunId = "export-main";
const target = STORY_AGENTS[0]!.selection;
const snapshotSchema = threadsContract.snapshot["~orpc"].outputSchema!;

function taskFor(sample: Sample, now: number): DelegationSummary {
  const { id, status, elapsed } = sample;
  const completed = status === "completed";
  const consumption = completed ? sample.consumption ?? null : null;
  const settled = completed || status === "failed" || status === "cancelled";
  const at = new Date(now - (settled ? 10_000 : 0)).toISOString();
  const createdAt = new Date(Date.parse(at) - elapsed * 1000).toISOString();
  return delegationSummarySchema.parse({
    id, parentThreadId: "export", parentRunId, title: sample.title, handle: "export-" + id,
    childThreadId: "member-" + id, boundRunId: status === "queued" ? null : "run-" + id,
    boundAttemptId: status === "queued" ? null : "attempt-" + id,
    requestedTarget: target, actualTarget: status === "failed" || status === "queued" ? null : target,
    status, canFollowUp: !sample.observe, runtimeMode: sample.diff && !sample.observe ? "auto" : "read-only",
    blockedReason: status === "blocked" ? "awaiting_request" : null,
    resultReady: completed, consumptionState: consumption,
    errorCode: status === "failed" ? "mcp_unavailable" : null,
    errorMessage: status === "failed" ? sample.reply : null,
    createdAt, updatedAt: at, settledAt: settled ? at : null, elapsedMs: elapsed * 1000,
    readAt: consumption && consumption !== "awaiting_read" ? new Date(now - 5000).toISOString() : null,
    consumedAt: consumption === "consumed" ? new Date(now).toISOString() : null,
  });
}

function pendingFor(sample: Sample, task: DelegationSummary): PendingRequest[] {
  if (!sample.request || task.status !== "blocked") return [];
  const shared = {
    id: "decision-" + task.id, status: "pending", attemptId: "attempt-" + task.id,
    providerSessionId: "session-" + task.id, providerTurnId: "turn-" + task.id,
  } as const;
  return sample.request === "approval" ? [{
    ...shared, kind: "approval", prompt: "允许运行 pnpm export:check --timezone Asia/Shanghai 吗？", allowedDecisions: ["accept", "decline"],
  }] : [{
    ...shared, kind: "user_input", questions: [{ id: "number", prompt: "门店编号是否计入文件名长度上限？",
      options: [{ id: "include", label: "计入上限" }, { id: "exclude", label: "单独保留" }] }],
  }];
}

function snapshotFor(sample: Sample, task: DelegationSummary): ThreadSnapshotWithHistory {
  const { childThreadId: threadId, boundRunId: runId, createdAt, updatedAt } = task;
  const active = !task.settledAt && runId !== null;
  const binding = { instanceId: target.instanceId, providerThreadId: "session-" + sample.id };
  const turnId = "turn-" + sample.id;
  const root = "/workspace/exports/" + sample.id;
  const worktreeId = "worktree-" + sample.id;
  const status = active ? "running" : task.status === "completed" ? "succeeded" : task.status;
  const pendingRequests = pendingFor(sample, task);
  const error = task.errorMessage ? { message: task.errorMessage } : undefined;
  const run = {
    id: runId, threadId, inputId: "input-" + sample.id, createdAt, startedAt: createdAt, status, error,
    finishedAt: task.settledAt, result: sample.reply,
    firstContext: {
      projectId: "orders", worktreeId, checkout: { root, branch: "export/" + sample.id, head: "63960d84" },
      selection: target, policy: { cwd: root, runtimeMode: task.runtimeMode ?? "read-only", interactionMode: "default" },
    },
  };
  const toolCalls = [{ toolCallId: "read-" + sample.id, providerTurnId: turnId, name: "read", actionKind: "read", status: "completed", target: filename },
    ...(sample.diff && task.status === "completed" && !sample.observe ? [{
      toolCallId: "edit-" + sample.id, providerTurnId: turnId, name: "fileChange", actionKind: "edit", status: "completed", target: filename,
      detail: { diff: sample.diff, files: [{ path: filename, kind: "modify", additions: 1, deletions: 1 }] },
    }] : [])];
  return snapshotSchema.parse({
    thread: {
      id: threadId, projectId: "orders", parentThreadId: task.parentThreadId, worktreeId,
      title: sample.title, queueState: "active", queuePauseReason: null, settledAt: null, createdAt, updatedAt,
      activeRun: active ? { runId, status: "running" } : null, latestProvider: binding.instanceId,
      canFollowUp: task.canFollowUp, runtimeMode: task.runtimeMode,
    },
    throughSeq: 7, pendingRequests, bindings: [binding], runs: runId ? [run] : [],
    attempts: runId ? [{
      ...binding, id: task.boundAttemptId, runId, dispatchedAt: createdAt, dispatch: { kind: "possiblyDelivered", loss: null },
      native: active ? { kind: "identified", turnId, startedAt: createdAt } : {
        kind: "terminal", turnId, startedAt: createdAt, endedAt: task.settledAt, observedAt: updatedAt, outcome: task.status, ...(error && { error }),
      },
    }] : [],
    history: runId ? [{ binding, status: "available", value: {
      threadId, providerThreadId: binding.providerThreadId, capturedAt: updatedAt, title: sample.title, latestTurn: null,
      pendingRequests, toolCalls: error ? [] : toolCalls,
      messages: [
        { messageId: "prompt-" + sample.id, providerTurnId: turnId, role: "user", text: sample.prompt },
        ...(!error && task.status !== "cancelled" ? [{ messageId: "reply-" + sample.id, providerTurnId: turnId, role: "assistant", text: sample.reply }] : []),
      ],
    } }] : [],
  });
}

export function parentMessage(role: "assistant" | "user", text: string): DelegationEvent {
  const messageId = crypto.randomUUID();
  if (role === "user") return { kind: "message", message: { role, text, messageId, instance: "pi-local", threadId: "export" } };
  const event = threadLiveStreamEventSchema.parse({
    type: "live.message", threadId: "export", runId: parentRunId, attemptId: "parent-attempt",
    message: { role, providerTurnId: "parent-turn", text, messageId },
  });
  if (event.type !== "live.message") throw new Error("Expected a parent message");
  return { kind: "message", message: { ...event.message, threadId: event.threadId, instance: "pi-local" } };
}

function dispatchEvent(task?: DelegationSummary): DelegationEvent {
  const event = threadLiveStreamEventSchema.parse({
    type: "live.tool_call", threadId: "export", runId: task?.parentRunId ?? "rejected-run", attemptId: "parent-attempt",
    toolCall: { toolCallId: task ? "spawn-" + task.id : "rejected-tool", name: "agent_spawn", providerTurnId: "parent-turn", actionKind: "mcp",
      status: task ? "completed" : "failed", detail: { output: task ? JSON.stringify({
        delegationId: task.id, childThreadId: task.childThreadId, handle: task.handle, requestedTarget: task.requestedTarget,
        actualTarget: null, status: "queued",
      }) : "scope_not_enforceable" } },
  });
  if (event.type !== "live.tool_call") throw new Error("Expected a tool call");
  return { kind: "tool", call: event.toolCall, runId: event.runId };
}

export function delegationScenario(scene: DelegationScene) {
  const samples: readonly Sample[] = cases[scene];
  const now = Date.now();
  const tasks = samples.map(sample => taskFor(sample, now));
  const snapshots: Record<string, ThreadSnapshotWithHistory> = {};
  const results: Record<string, DelegationResultView> = {};
  const events: DelegationEvent[] = [];
  if (tasks.length) events.push(parentMessage("user", "修复订单导出时的文件名问题：超长店名不能丢扩展名，导出日期按门店时区计算。"),
    parentMessage("assistant", "我把文件名和日期拆开处理，分别核对边界条件。"));
  tasks.forEach((task, index) => {
    const sample = samples[index]!;
    snapshots[task.childThreadId] = snapshotFor(sample, task);
    if (task.resultReady) results[task.id] = delegationResultViewSchema.parse({
      delegationId: task.id, handle: task.handle, runtimeMode: task.runtimeMode, canFollowUp: task.canFollowUp,
      resultReady: true, status: task.status,
      body: sample.reply, refs: [filename + (sample.id === "date" ? ":23" : ":41")],
    });
    if (index === 2) events.push(parentMessage("assistant", scene === "default"
      ? "接下来一起验证长文件名和跨日导出的结果。" : "我会分别保留各项任务的记录。"));
    events.push(dispatchEvent(task));
  });
  if (scene === "issues") {
    events.push(parentMessage("user", "再请另一名成员检查文件权限。"));
    events.push(dispatchEvent());
    events.push({ kind: "rejected", record: delegationNotDispatchedSchema.parse({
      inputId: "rejected", parentRunId: "rejected-run", requestedTarget: STORY_AGENTS[3]!.selection, status: "not_dispatched",
      reasonCode: "scope_not_enforceable", reasonMessage: "Selected driver cannot enforce the requested scope.", at: new Date(now).toISOString(),
    }) });
  }
  const members: DelegationMemberSummary[] = tasks.map(task => ({
    childThreadId: task.childThreadId,
    parentThreadId: task.parentThreadId,
    displayName: task.title ?? task.role ?? task.handle,
    latestHandle: task.handle,
    latestDelegationId: task.id,
    latestStatus: task.status,
    runtimeMode: task.runtimeMode ?? "read-only",
    requestedTarget: task.requestedTarget,
    actualTarget: task.actualTarget,
    reuse: task.status === "cancelled"
      ? { canFollowUp: false, reasonCode: "cancelled" }
      : task.canFollowUp === false || !delegationPermissions(task).canFollowUp
        ? { canFollowUp: false, reasonCode: "caller_not_authorized" }
        : { canFollowUp: true },
    taskCount: 1,
    latestTaskAt: task.createdAt,
    tasks: [{
      delegationId: task.id,
      handle: task.handle,
      parentRunId: task.parentRunId,
      followUpInputId: task.followUpInputId ?? null,
      boundRunId: task.boundRunId,
      boundAttemptId: task.boundAttemptId,
      ...(task.role !== undefined && { role: task.role }),
      ...(task.title !== undefined && { title: task.title }),
      status: task.status,
      requestedTarget: task.requestedTarget,
      actualTarget: task.actualTarget,
      runtimeMode: task.runtimeMode ?? "read-only",
      resultReady: task.resultReady,
      consumptionState: task.consumptionState,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      settledAt: task.settledAt,
    }],
  }));
  return { tasks, members, snapshots, results, events };
}
