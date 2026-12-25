import type { LivePlan } from "@workloom/contracts";
import {
  INITIAL_DUAL_REQUESTS,
  MEMBER_DECISION_ITEM,
  RESOLVED_DUAL_RECEIPTS,
  getBatch2Plans,
  type Batch2ScenarioId,
  type ConnectionState,
  type DecisionOutcome,
  type DecisionReceiptItem,
  type DecisionRequestItem,
} from "./reply-batch2-fixtures";
import type { TaskRunStatus } from "./reply-batch1-task-progress";

export function initialTaskOpenForSeed(seed: Batch2ScenarioSeed): boolean {
  const done = seed.plan.length > 0 && seed.plan.every((p) => p.status === "completed");
  return !(
    done ||
    seed.runStatus === "succeeded" ||
    seed.runStatus === "stopped" ||
    seed.runStatus === "failed"
  );
}

function timeStampNow(): string {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function buildLocalDecisionReceipt(
  item: DecisionRequestItem,
  attemptId: string,
  outcome: DecisionOutcome,
): DecisionReceiptItem {
  return {
    requestId: item.request.id,
    attemptId,
    ownerKind: item.ownerKind,
    ownerLabel: item.ownerLabel,
    threadId: item.threadId,
    sourceTag: item.sourceTag,
    prompt: item.summary,
    outcome,
    submitCount: 1,
    resolvedAtLabel: timeStampNow(),
    origin: "local_simulated",
  };
}

export function mergeStopInvalidatedReceipts(
  existing: readonly DecisionReceiptItem[],
  pending: readonly DecisionRequestItem[],
  fallbackAttemptId: string,
  submitCounts: Readonly<Record<string, number>>,
): DecisionReceiptItem[] {
  const seen = new Set(existing.map((r) => r.requestId));
  const now = timeStampNow();
  const added: DecisionReceiptItem[] = pending
    .filter((item) => !seen.has(item.request.id))
    .map((item) => ({
      requestId: item.request.id,
      attemptId: item.request.attemptId ?? fallbackAttemptId,
      ownerKind: item.ownerKind,
      ownerLabel: item.ownerLabel,
      threadId: item.threadId,
      sourceTag: item.sourceTag,
      prompt: item.summary,
      outcome: "invalidated_by_stop",
      submitCount: submitCounts[item.request.id] ?? 0,
      resolvedAtLabel: now,
      origin: "local_simulated",
    }));
  return [...existing, ...added];
}

export function mergeRemoteResolvedMemberReceipt(
  existing: readonly DecisionReceiptItem[],
): DecisionReceiptItem[] {
  if (existing.some((r) => r.requestId === MEMBER_DECISION_ITEM.request.id)) {
    return [...existing];
  }
  return [
    ...existing,
    {
      requestId: MEMBER_DECISION_ITEM.request.id,
      attemptId: MEMBER_DECISION_ITEM.request.attemptId ?? "child-attempt-1",
      ownerKind: "member",
      ownerLabel: MEMBER_DECISION_ITEM.ownerLabel,
      threadId: MEMBER_DECISION_ITEM.threadId,
      sourceTag: MEMBER_DECISION_ITEM.sourceTag,
      prompt: MEMBER_DECISION_ITEM.summary,
      outcome: "resolved_remotely",
      submitCount: 0,
      resolvedAtLabel: timeStampNow(),
      origin: "remote_snapshot",
    },
  ];
}

export const BATCH2_SCENARIO_OPTIONS: readonly { label: string; value: Batch2ScenarioId }[] = [
  { label: "等待双待办（主线程 + 成员）", value: "waiting-dual" },
  { label: "等待中断线重连", value: "waiting-disconnect" },
  { label: "断线期间远端状态已变", value: "reconnect-changed" },
  { label: "执行失败 2/5（定位第 5 步）", value: "failure-locate" },
  { label: "已停止 2/5（动效结束）", value: "stopped" },
  { label: "刷新回执不可重提", value: "receipts-after-refresh" },
  { label: "延迟提交防重提", value: "submit-once-delayed" },
  { label: "已完成 5/5（默认折叠）", value: "completed-collapsed" },
];

export interface Batch2ScenarioSeed {
  readonly attemptId: string;
  readonly runStatus: TaskRunStatus;
  readonly connectionState: ConnectionState;
  readonly remoteChangedWhileOffline: boolean;
  readonly plan: LivePlan;
  readonly step5Failed: boolean;
  readonly step11Status: "running" | "completed" | "failed" | "declined";
  readonly latestAction: string;
  readonly errorReason?: string;
  readonly elapsedSeconds: number;
  readonly pendingItems: readonly DecisionRequestItem[];
  readonly receipts: readonly DecisionReceiptItem[];
  readonly includeFinalAnswer: boolean;
  readonly submitDelayMs: number;
  readonly lastSeq: number;
}

export function getBatch2ScenarioSeed(id: Batch2ScenarioId): Batch2ScenarioSeed {
  const plans = getBatch2Plans();
  switch (id) {
    case "waiting-disconnect":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        connectionState: "disconnected",
        remoteChangedWhileOffline: false,
        plan: plans.running,
        step5Failed: true,
        step11Status: "running",
        latestAction: "连接中断，等待恢复",
        elapsedSeconds: 48,
        pendingItems: INITIAL_DUAL_REQUESTS,
        receipts: [],
        includeFinalAnswer: false,
        submitDelayMs: 0,
        lastSeq: 42,
      };
    case "reconnect-changed":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        connectionState: "disconnected",
        remoteChangedWhileOffline: true,
        plan: plans.running,
        step5Failed: true,
        step11Status: "running",
        latestAction: "连接中断，等待重连同步",
        elapsedSeconds: 56,
        pendingItems: INITIAL_DUAL_REQUESTS,
        receipts: [],
        includeFinalAnswer: false,
        submitDelayMs: 0,
        lastSeq: 44,
      };
    case "failure-locate":
      return {
        attemptId: "attempt-1",
        runStatus: "failed",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.stopped,
        step5Failed: true,
        step11Status: "declined",
        latestAction: "执行失败：未找到 statement_timeout 配置",
        errorReason: "第 5 步检查未找到查询超时上限配置。",
        elapsedSeconds: 54,
        pendingItems: [],
        receipts: [],
        includeFinalAnswer: false,
        submitDelayMs: 0,
        lastSeq: 49,
      };
    case "stopped":
      return {
        attemptId: "attempt-1",
        runStatus: "stopped",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.stopped,
        step5Failed: true,
        step11Status: "declined",
        latestAction: "已停止当前排查",
        errorReason: "已手动停止，未完成步骤保持原状。",
        elapsedSeconds: 51,
        pendingItems: [],
        receipts: [
          {
            requestId: INITIAL_DUAL_REQUESTS[0]!.request.id,
            attemptId: "attempt-1",
            ownerKind: "main",
            ownerLabel: INITIAL_DUAL_REQUESTS[0]!.ownerLabel,
            threadId: INITIAL_DUAL_REQUESTS[0]!.threadId,
            sourceTag: INITIAL_DUAL_REQUESTS[0]!.sourceTag,
            prompt: INITIAL_DUAL_REQUESTS[0]!.summary,
            outcome: "invalidated_by_stop",
            submitCount: 0,
            resolvedAtLabel: "15:41:52",
            origin: "local_simulated",
          },
          {
            requestId: INITIAL_DUAL_REQUESTS[1]!.request.id,
            attemptId: "child-attempt-1",
            ownerKind: "member",
            ownerLabel: INITIAL_DUAL_REQUESTS[1]!.ownerLabel,
            threadId: INITIAL_DUAL_REQUESTS[1]!.threadId,
            sourceTag: INITIAL_DUAL_REQUESTS[1]!.sourceTag,
            prompt: INITIAL_DUAL_REQUESTS[1]!.summary,
            outcome: "invalidated_by_stop",
            submitCount: 0,
            resolvedAtLabel: "15:41:52",
            origin: "local_simulated",
          },
        ],
        includeFinalAnswer: false,
        submitDelayMs: 0,
        lastSeq: 47,
      };
    case "receipts-after-refresh":
      return {
        attemptId: "attempt-1",
        runStatus: "succeeded",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.completed,
        step5Failed: true,
        step11Status: "completed",
        latestAction: "已完成：pnpm --filter billing test:export",
        elapsedSeconds: 89,
        pendingItems: [],
        receipts: RESOLVED_DUAL_RECEIPTS,
        includeFinalAnswer: true,
        submitDelayMs: 0,
        lastSeq: 63,
      };
    case "submit-once-delayed":
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.running,
        step5Failed: false,
        step11Status: "running",
        latestAction: "等待确认继续排查",
        elapsedSeconds: 36,
        pendingItems: INITIAL_DUAL_REQUESTS,
        receipts: [],
        includeFinalAnswer: false,
        submitDelayMs: 900,
        lastSeq: 40,
      };
    case "completed-collapsed":
      return {
        attemptId: "attempt-1",
        runStatus: "succeeded",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.completed,
        step5Failed: true,
        step11Status: "completed",
        latestAction: "已完成：pnpm --filter billing test:export",
        elapsedSeconds: 97,
        pendingItems: [],
        receipts: RESOLVED_DUAL_RECEIPTS,
        includeFinalAnswer: true,
        submitDelayMs: 0,
        lastSeq: 68,
      };
    default:
      return {
        attemptId: "attempt-1",
        runStatus: "running",
        connectionState: "connected",
        remoteChangedWhileOffline: false,
        plan: plans.running,
        step5Failed: true,
        step11Status: "running",
        latestAction: "等待确认读取与写入操作",
        elapsedSeconds: 42,
        pendingItems: INITIAL_DUAL_REQUESTS,
        receipts: [],
        includeFinalAnswer: false,
        submitDelayMs: 0,
        lastSeq: 42,
      };
  }
}
