import type {
  Attempt,
  AttemptPlanSnapshot,
  DelegationMemberSummary,
  LivePlan,
  PendingRequest,
  Run,
  ThreadLiveSnapshot,
  ThreadSnapshotWithHistory,
} from "@workloom/contracts";

export type HistoryAttemptRecord = {
  id: string;
  labelIndex: number;
  runStatus: Run["status"] | "interrupted" | "unknown";
  finishedAt?: string | undefined;
  duration?: string | undefined;
  snapshot?: AttemptPlanSnapshot | undefined;
};

export type FloatingTaskProgress = {
  runId?: string | undefined;
  attemptId?: string | undefined;
  runStatus: Run["status"] | "interrupted" | "unknown";
  snapshot?: AttemptPlanSnapshot | undefined;
  pendingRequests?: readonly PendingRequest[] | undefined;
  waitingConfirmation?: boolean | undefined;
  connected: boolean;
  holdingQueue?: boolean | undefined;
  stopping?: boolean | undefined;
  ready?: boolean | undefined;
};

export type TaskProgressExecutionState =
  | "succeeded"
  | "failed"
  | "cancelled"
  | "interrupted"
  | "unknown"
  | "offline"
  | "stopping"
  | "held"
  | "waitingApproval"
  | "waitingInput"
  | "waitingRequest"
  | "queued"
  | "finalizing"
  | "running";

type TaskProgressPlacement = "current" | "history" | "none";

export type TaskProgressInput = {
  runStatus: Run["status"] | "interrupted" | "unknown";
  attemptId?: string | undefined;
  snapshot?: AttemptPlanSnapshot | undefined;
  pendingRequests?: readonly PendingRequest[] | undefined;
  waitingConfirmation?: boolean | undefined;
  connected: boolean;
  holdingQueue?: boolean | undefined;
  stopping?: boolean | undefined;
  members?: readonly DelegationMemberSummary[] | undefined;
  target: "current" | "history";
};

export type TaskProgressProjection = {
  state: TaskProgressExecutionState;
  connected: boolean;
  terminal: boolean;
  placement: TaskProgressPlacement;
  attemptId: string | undefined;
  revision: number | undefined;
  plan: LivePlan;
  completedCount: number;
  totalCount: number;
  activeSteps: LivePlan;
  primaryActiveStep: string | undefined;
  extraActiveCount: number;
  hasPlan: boolean;
  canAnimate: boolean;
  isAllCompleted: boolean;
  needsRequestJump: boolean;
  hasPriorityAlert: boolean;
  priorityAlertKind: "issue" | "approval" | "input" | "request" | "offline" | undefined;
  memberCount: number;
};

const TERMINAL_STATUSES = new Set<TaskProgressInput["runStatus"]>([
  "succeeded",
  "failed",
  "cancelled",
  "interrupted",
  "unknown",
]);

function resolveExecutionState(input: TaskProgressInput, plan: LivePlan): TaskProgressExecutionState {
  // 1. Host-confirmed terminal state always wins.
  if (input.runStatus === "unknown") return "unknown";
  if (input.runStatus === "succeeded") return "succeeded";
  if (input.runStatus === "failed") return "failed";
  if (input.runStatus === "cancelled") return "cancelled";
  if (input.runStatus === "interrupted") return "interrupted";

  // 2. Offline is connection state; keep last known count without claiming live execution.
  if (!input.connected) return "offline";

  // 3. Explicit stop / hold / pending user actions / queue, in strict PLAN precedence.
  if (input.stopping) return "stopping";
  if (input.holdingQueue) return "held";

  const requests = input.pendingRequests ?? [];
  if (requests.some(request => request.kind === "approval")) return "waitingApproval";
  if (requests.some(request => request.kind === "user_input")) return "waitingInput";
  if (input.waitingConfirmation) return "waitingRequest";
  if (input.runStatus === "queued") return "queued";

  // 4. Running with non-empty plan all checked -> finishing up (never declare success).
  if (plan.length > 0 && plan.every(item => item.status === "completed")) return "finalizing";

  // 5. Remaining running state.
  return "running";
}

/**
 * Pure single-source projection for task progress per PLAN.md.
 * No side effects and no internal store; current and history share the exact same rules.
 */
export function deriveTaskProgress(input: TaskProgressInput): TaskProgressProjection {
  const planMatchesAttempt =
    input.snapshot && (!input.attemptId || input.snapshot.attemptId === input.attemptId)
      ? input.snapshot
      : undefined;

  const plan: LivePlan = planMatchesAttempt?.plan ?? [];
  const hasPlan = plan.length > 0;
  const completedCount = plan.filter(item => item.status === "completed").length;
  const totalCount = plan.length;
  const activeSteps: LivePlan = plan.filter(item => item.status === "inProgress");
  const primaryActiveStep = activeSteps[0]?.step;
  const extraActiveCount = Math.max(0, activeSteps.length - 1);
  const terminal = TERMINAL_STATUSES.has(input.runStatus);
  const state = resolveExecutionState(input, plan);

  let placement: TaskProgressPlacement = "none";
  if (hasPlan) {
    placement = input.target === "history" || terminal ? "history" : "current";
  }

  const canAnimate = !terminal && input.connected && state === "running";
  const needsRequestJump =
    !terminal &&
    input.connected &&
    (state === "waitingApproval" || state === "waitingInput" || state === "waitingRequest");

  let priorityAlertKind: TaskProgressProjection["priorityAlertKind"];
  if (!terminal) {
    if (!input.connected) priorityAlertKind = "offline";
    else if (state === "waitingApproval") priorityAlertKind = "approval";
    else if (state === "waitingInput") priorityAlertKind = "input";
    else if (state === "waitingRequest") priorityAlertKind = "request";
  }

  return {
    state,
    connected: input.connected,
    terminal,
    placement,
    attemptId: input.attemptId,
    revision: planMatchesAttempt?.revision,
    plan,
    completedCount,
    totalCount,
    activeSteps,
    primaryActiveStep,
    extraActiveCount,
    hasPlan,
    canAnimate,
    isAllCompleted: hasPlan && completedCount === totalCount,
    needsRequestJump,
    hasPriorityAlert: priorityAlertKind !== undefined,
    priorityAlertKind,
    memberCount: input.members?.length ?? 0,
  };
}

/**
 * Computes whether a newly observed incomplete plan should auto-expand once.
 * Returns true only when actively viewing, no manual decision exists for this attempt,
 * the run is non-terminal, connected, and the plan contains at least one incomplete item.
 */
export function shouldAutoExpandPlan(options: {
  viewingLive: boolean;
  alreadyAutoExpanded: boolean;
  hasManualPreference: boolean;
  projection: TaskProgressProjection;
}): boolean {
  if (!options.viewingLive || !options.projection.connected) return false;
  if (options.alreadyAutoExpanded || options.hasManualPreference) return false;
  if (options.projection.terminal || !options.projection.hasPlan) return false;
  if (options.projection.isAllCompleted) return false;
  return options.projection.placement === "current";
}

/**
 * Selects the newest plan snapshot strictly belonging to { threadId, runId, attemptId }.
 * Compares live SSE snapshot and persisted plansByAttempt by revision; empty arrays are
 * valid explicit clears and never fall back to older revisions or other attempts.
 */
export function selectCurrentTaskPlanSnapshot({
  threadId,
  runId,
  attemptId,
  live,
  plansByAttempt,
}: {
  threadId: string;
  runId: string | undefined;
  attemptId: string | undefined;
  live: ThreadLiveSnapshot | null | undefined;
  plansByAttempt: ThreadSnapshotWithHistory["plansByAttempt"] | undefined;
}): AttemptPlanSnapshot | undefined {
  if (!runId || !attemptId) return undefined;
  const savedCandidate = plansByAttempt?.[attemptId];
  const saved =
    savedCandidate && savedCandidate.attemptId === attemptId && savedCandidate.runId === runId
      ? savedCandidate
      : undefined;
  const liveHasPlan =
    live &&
    live.threadId === threadId &&
    live.runId === runId &&
    live.attemptId === attemptId &&
    live.plan !== undefined &&
    live.planRevision !== undefined;
  if (!liveHasPlan) return saved;
  if (saved && saved.revision >= live.planRevision!) return saved;
  return {
    runId,
    attemptId,
    revision: live.planRevision!,
    plan: live.plan!,
    updatedAt: live.startedAt,
  };
}

/**
 * Resolves the honest display status for a historical Attempt inside a Run.
 */
export function deriveAttemptRunStatus(
  attempt: Attempt | undefined,
): Run["status"] | "interrupted" | "unknown" {
  if (attempt) {
    if (attempt.dispatch.kind === "possiblyDelivered" && attempt.dispatch.loss?.reason === "hostRestart") {
      return "interrupted";
    }
    if (attempt.native.kind === "terminal") {
      if (attempt.native.outcome === "completed") return "succeeded";
      if (attempt.native.outcome === "failed") return "failed";
      return "cancelled";
    }
    if (attempt.dispatch.kind === "notSent" || attempt.dispatch.kind === "rejected") {
      return "failed";
    }
  }
  return "unknown";
}
