import { AlertCircle, Check, Circle, CircleDot, Clock3, LoaderCircle, Pause, Users } from "lucide-react";
import type { TFunction } from "i18next";
import type { ThreadSummary } from "@workloom/contracts";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { heldRunId } from "@/lib/thread-status";

type Context = ReturnType<typeof useThreadIndex>["contexts"][string];

export function needsAttention(thread: ThreadSummary) {
  return (thread.pendingRequestCount ?? 0) > 0;
}

export function sidebarActivity(thread: ThreadSummary) {
  return thread.activeRun?.status ?? ((thread.activeDelegationCount ?? 0) > 0 ? "running" : null);
}

export type SidebarStatus = "attention" | "paused" | "queued" | "running" | "members" | "failed" | "unread" | "idle";

export function sidebarStatus(thread: ThreadSummary, context: Context | undefined, visited?: string): SidebarStatus {
  if (needsAttention(thread) || context?.attention) return "attention";
  if (heldRunId(thread)) return "paused";
  if (thread.activeRun?.status === "queued") return "queued";
  if (thread.activeRun?.status === "running") return "running";
  if ((thread.activeDelegationCount ?? 0) > 0) return "members";
  if (context?.completedAt && (!visited || Date.parse(context.completedAt) > Date.parse(visited))) {
    return context.failure ? "failed" : "unread";
  }
  return "idle";
}

export const indicators = {
  attention: { text: "activityAttention", ink: "text-amber", dot: "bg-amber", icon: CircleDot },
  paused: { text: "activityPaused", ink: "text-amber", dot: "bg-amber", icon: Pause },
  queued: { text: "phasePreparing", ink: "text-secondary", dot: "bg-secondary", icon: Clock3 },
  running: { text: "running", ink: "text-blue", dot: "bg-blue", icon: LoaderCircle },
  members: { text: "activityMembers", ink: "text-blue", dot: "bg-blue", icon: Users },
  failed: { text: "unreadFailed", ink: "text-danger", dot: "bg-danger", icon: AlertCircle },
  unread: { text: "unread", ink: "text-sage", dot: "bg-sage", icon: Check },
  idle: { text: "idle", ink: "text-muted", dot: "", icon: Circle },
} as const;

export function statusText(t: TFunction<"workbench">, status: SidebarStatus, members = 0) {
  return status === "members" ? t("activityMembers", { count: members }) : t(indicators[status].text);
}

export const groupPriority = ["attention", "failed", "unread", "paused", "queued", "running", "members"] as const;
