import type { ThreadSummary } from "@workloom/contracts";

export function rowKind(thread: ThreadSummary, active: boolean, visited?: string) {
  if (thread.block?.kind === "needsReconciliation") return "attention";
  if (thread.block?.kind === "threadBusy") return thread.block.status === "running" ? "running" : "queued";
  if (!active && !thread.block && thread.settledAt === null && (!visited || Date.parse(thread.updatedAt) > Date.parse(visited))) return "unread";
  return "ready";
}

export type RowKind = ReturnType<typeof rowKind>;
