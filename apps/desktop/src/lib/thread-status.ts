import type { PendingRequest, ThreadSummary } from "@workloom/contracts";

/** A paused queue can also sit behind a running task. Only the retained head is on hold. */
export function heldRunId(thread: ThreadSummary | undefined) {
  return thread?.activeRun?.status === "queued" && !thread.activeRun.originalResume &&
    thread.queueState === "paused" && thread.queuePauseReason === "user_stop"
    ? thread.activeRun.runId : undefined;
}

export const runLabelKeys = {
  queued: "queued", running: "running", succeeded: "completed", failed: "runFailed", cancelled: "cancelled",
} as const;

export function waitingLabelKey(requests: readonly PendingRequest[]) {
  const question = requests.some(request => request.kind === "user_input");
  const approval = requests.some(request => request.kind === "approval");
  if (question && !approval) return "phaseWaitingAnswer";
  if (approval && !question) return "phaseWaitingApproval";
  return "phaseWaitingRequest";
}
