import type { Run, ThreadSummary } from "@workloom/contracts";

export function isActiveRunStatus(status: Run["status"]): status is "queued" | "running" {
  return status === "queued" || status === "running";
}

// A retained queue head is active but cannot receive steering.
export function runningRunId(thread: ThreadSummary | undefined) {
  return thread?.activeRun?.status === "running" ? thread.activeRun.runId : undefined;
}
