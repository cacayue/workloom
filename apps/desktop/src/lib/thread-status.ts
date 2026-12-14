import type { PendingRequest } from "@workloom/contracts";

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
