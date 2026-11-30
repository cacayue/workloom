import type { RunId, ThreadSendBlock } from "@workloom/contracts";

export function evaluateThreadSendBlock(activeRun: { id: RunId; status: "queued" | "running" } | null): ThreadSendBlock | null {
  return activeRun && { kind: "threadBusy", runId: activeRun.id, status: activeRun.status };
}
