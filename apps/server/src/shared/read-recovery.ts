import type { ThreadToolCall } from "@workloom/contracts";

// One tracker per attempt. Never serialize the target or infer recovery from the turn outcome.
export class ReadRecovery {
  private readonly failures = new Map<string, Set<string>>();

  observe(call: ThreadToolCall): string[] {
    if (call.actionKind !== "read" || !call.target || call.status === "running" || call.status === "declined") return [];
    const key = JSON.stringify([call.providerTurnId, call.name, call.target]);
    const ids = this.failures.get(key);
    if (call.status === "failed") {
      if (ids) ids.add(call.toolCallId);
      else this.failures.set(key, new Set([call.toolCallId]));
      return [];
    }
    if (!ids) return [];
    this.failures.delete(key);
    ids.delete(call.toolCallId);
    return [...ids];
  }
}
