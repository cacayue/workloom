import type { RunId, ThreadSendBlock } from "@workloom/contracts";

export function evaluateThreadSendBlock(activeRun: { id: RunId; status: "queued" | "running" } | null): ThreadSendBlock | null {
  return activeRun && { kind: "threadBusy", runId: activeRun.id, status: activeRun.status };
}

export function isMaintenanceCommand(prompt: string) {
  return /^\s*\/(?:clear|compact)(?:\s|$)/.test(prompt);
}

export function allowsSteer(prompt: string, mode: "auto" | "queue" | "steer" = "auto") {
  return mode !== "queue" && !isMaintenanceCommand(prompt);
}
