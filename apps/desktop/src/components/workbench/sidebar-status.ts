import type { ThreadSummary } from "@workloom/contracts";

export function rowKind(thread: ThreadSummary, active: boolean, visited?: string) {
  if (thread.activeRun) return thread.activeRun.status === "running" ? "running" : "queued";
  if (!active && !thread.activeRun && thread.settledAt === null && (!visited || Date.parse(thread.updatedAt) > Date.parse(visited))) return "unread";
  return "ready";
}

export type RowKind = ReturnType<typeof rowKind>;
