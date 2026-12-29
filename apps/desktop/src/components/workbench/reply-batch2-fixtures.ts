import {
  threadLiveStreamEventSchema,
  threadsContract,
  type LivePlan,
  type PendingRequest,
  type RespondRuntimeRequestBody,
} from "@workloom/contracts";
import {
  PLAN_COMPLETED_5_OF_5,
  PLAN_RUNNING_1_OF_5,
  PLAN_STOPPED_2_OF_5,
  buildTraceEntries,
  type MarkdownBlockItem,
} from "./reply-batch1-fixtures";

export type Batch2ScenarioId =
  | "waiting-dual"
  | "waiting-disconnect"
  | "reconnect-changed"
  | "failure-locate"
  | "stopped"
  | "receipts-after-refresh"
  | "submit-once-delayed"
  | "completed-collapsed";

type DecisionOwnerKind = "main" | "member";

export type ConnectionState = "connected" | "disconnected" | "reconnecting";

export type DecisionOutcome =
  | "allowed"
  | "declined"
  | "invalidated_by_stop"
  | "resolved_remotely";

type ApprovalPendingRequest = Extract<PendingRequest, { kind: "approval" }>;

export interface DecisionRequestItem {
  readonly request: ApprovalPendingRequest;
  readonly ownerKind: DecisionOwnerKind;
  readonly ownerLabel: string;
  readonly threadId: string;
  readonly sourceTag: string;
  readonly summary: string;
}

export interface DecisionReceiptItem {
  readonly requestId: string;
  readonly attemptId: string;
  readonly ownerKind: DecisionOwnerKind;
  readonly ownerLabel: string;
  readonly threadId: string;
  readonly sourceTag: string;
  readonly prompt: string;
  readonly outcome: DecisionOutcome;
  readonly submitCount: number;
  readonly resolvedAtLabel: string;
  readonly origin: "local_simulated" | "remote_snapshot" | "refreshed_snapshot";
}

export interface RecipientOption {
  readonly value: string;
  readonly label: string;
  readonly roleHint: string;
}

const MAIN_THREAD_ID = "refund";
const MEMBER_REVIEW_THREAD_ID = "child-review-1";
const MEMBER_VERIFY_THREAD_ID = "child-verify-1";

export const RECIPIENT_OPTIONS: readonly RecipientOption[] = [
  { value: MAIN_THREAD_ID, label: "主线程", roleHint: "main" },
  { value: MEMBER_REVIEW_THREAD_ID, label: "代码复核 · 移动端导出", roleHint: "member" },
  { value: MEMBER_VERIFY_THREAD_ID, label: "代码复核 · 历史补丁", roleHint: "member" },
];

export const DEFAULT_DRAFT_TEXT = "查完后帮我补一份游标分页的回滚说明。";

export const DEFAULT_RECIPIENT_ID = MEMBER_REVIEW_THREAD_ID;

export const BATCH2_PROSE_BLOCKS: readonly MarkdownBlockItem[] = [
  {
    id: "b2-prose-intro",
    markdown:
      "已定位退款导出超时的原因：批量查询缺少 `statement_timeout`，且分页仍使用大偏移 `OFFSET`。",
  },
];

export const BATCH2_FINAL_ANSWER_BLOCK: MarkdownBlockItem = {
  id: "b2-prose-final",
  markdown:
    "排查记录与修复建议已整理完毕，相关确认结果已记录在下方。",
};

function parseValidatedApproval(raw: {
  threadId: string;
  id: string;
  attemptId: string;
  providerSessionId: string;
  providerTurnId: string;
  prompt: string;
}): ApprovalPendingRequest {
  const event = threadLiveStreamEventSchema.parse({
    type: "live.request",
    threadId: raw.threadId,
    pendingRequests: [
      {
        id: raw.id,
        attemptId: raw.attemptId,
        providerSessionId: raw.providerSessionId,
        providerTurnId: raw.providerTurnId,
        status: "pending",
        kind: "approval",
        prompt: raw.prompt,
        allowedDecisions: ["accept", "decline"],
      },
    ],
  });
  if (event.type !== "live.request") {
    throw new Error("Expected live.request event for batch 2 fixture");
  }
  const req = event.pendingRequests[0]!;
  if (req.kind !== "approval") {
    throw new Error("Expected approval pending request");
  }
  return req;
}

const MAIN_DECISION_ITEM: DecisionRequestItem = {
  ownerKind: "main",
  ownerLabel: "主线程",
  threadId: MAIN_THREAD_ID,
  sourceTag: "主线程",
  summary: "读取 docs/plans/refund-export.md",
  request: parseValidatedApproval({
    threadId: MAIN_THREAD_ID,
    id: "req-b2-main-1",
    attemptId: "attempt-1",
    providerSessionId: "session-main-b2",
    providerTurnId: "turn-b2-1",
    prompt: "读取 docs/plans/refund-export.md 的补充章节",
  }),
};

/**
 * Managed sub-agent approvals intentionally allow only single-shot accept/decline
 * (no session/always scope), matching apps/server/src/runtime/DOCUMENTATION.md.
 */
export const MEMBER_DECISION_ITEM: DecisionRequestItem = {
  ownerKind: "member",
  ownerLabel: "代码复核 · 移动端导出",
  threadId: MEMBER_REVIEW_THREAD_ID,
  sourceTag: "代码复核 · 移动端导出",
  summary: "写入 .local/refund-check-notes.md",
  request: parseValidatedApproval({
    threadId: MEMBER_REVIEW_THREAD_ID,
    id: "req-b2-member-1",
    attemptId: "child-attempt-1",
    providerSessionId: "session-member-review",
    providerTurnId: "turn-child-1",
    prompt: "写入临时核对记录 .local/refund-check-notes.md",
  }),
};

export const INITIAL_DUAL_REQUESTS: readonly DecisionRequestItem[] = [
  MAIN_DECISION_ITEM,
  MEMBER_DECISION_ITEM,
];

export const RESOLVED_DUAL_RECEIPTS: readonly DecisionReceiptItem[] = [
  {
    requestId: MAIN_DECISION_ITEM.request.id,
    attemptId: MAIN_DECISION_ITEM.request.attemptId ?? "attempt-1",
    ownerKind: "main",
    ownerLabel: MAIN_DECISION_ITEM.ownerLabel,
    threadId: MAIN_DECISION_ITEM.threadId,
    sourceTag: MAIN_DECISION_ITEM.sourceTag,
    prompt: MAIN_DECISION_ITEM.summary,
    outcome: "allowed",
    submitCount: 1,
    resolvedAtLabel: "15:42:08",
    origin: "refreshed_snapshot",
  },
  {
    requestId: MEMBER_DECISION_ITEM.request.id,
    attemptId: MEMBER_DECISION_ITEM.request.attemptId ?? "child-attempt-1",
    ownerKind: "member",
    ownerLabel: MEMBER_DECISION_ITEM.ownerLabel,
    threadId: MEMBER_DECISION_ITEM.threadId,
    sourceTag: MEMBER_DECISION_ITEM.sourceTag,
    prompt: MEMBER_DECISION_ITEM.summary,
    outcome: "declined",
    submitCount: 1,
    resolvedAtLabel: "15:42:19",
    origin: "refreshed_snapshot",
  },
];

export function validateSubmittedDecision(
  threadId: string,
  requestId: string,
  body: RespondRuntimeRequestBody,
): RespondRuntimeRequestBody {
  const inputSchema = threadsContract.respondRequest["~orpc"].inputSchema!;
  const parsed = inputSchema.parse({ params: { threadId, requestId }, body });
  return parsed.body;
}

/** Validate a simulated authoritative reconnect snapshot against live stream contracts. */
export function parseReconnectSnapshotEvent(options: {
  pendingRequests: readonly PendingRequest[];
  phase: "waiting_request" | "tool" | "responding";
}) {
  return threadLiveStreamEventSchema.parse({
    type: "live.snapshot",
    snapshot: {
      threadId: MAIN_THREAD_ID,
      runId: "run-b2-1",
      attemptId: "attempt-1",
      providerId: "codex",
      startedAt: "2026-12-25T07:40:00Z",
      phase: options.phase,
      plan: options.phase === "waiting_request" ? PLAN_RUNNING_1_OF_5 : PLAN_STOPPED_2_OF_5,
      toolCalls: [],
      streamingMessages: [],
      pendingRequests: [...options.pendingRequests],
    },
  });
}

export function buildBatch2TraceEntries(options: {
  step5Failed: boolean;
  step11Status: "running" | "completed" | "failed" | "declined";
}) {
  return buildTraceEntries(options);
}

export function getBatch2Plans(): {
  running: LivePlan;
  stopped: LivePlan;
  completed: LivePlan;
} {
  return {
    running: PLAN_RUNNING_1_OF_5,
    stopped: PLAN_STOPPED_2_OF_5,
    completed: PLAN_COMPLETED_5_OF_5,
  };
}
