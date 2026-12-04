import { AlertCircle, Check, Circle, CircleDot, LoaderCircle } from "lucide-react";
import type { ThreadSummary } from "@workloom/contracts";
import type { useThreadIndex } from "@/features/thread/thread-index";

type Context = ReturnType<typeof useThreadIndex>["contexts"][string];
export function rowKind(thread: ThreadSummary, context: Context | undefined, visited?: string) {
  if (context?.attention) return "attention";
  if (thread.activeRun) return thread.activeRun.status;
  if (context?.completedAt && (!visited || Date.parse(context.completedAt) > Date.parse(visited))) {
    return context.failure ? "failed" : "unread";
  }
  return "idle";
}

export const indicators = {
  attention: { text: "attention", ink: "text-amber", dot: "bg-amber", icon: CircleDot },
  failed: { text: "unreadFailed", ink: "text-danger", dot: "bg-danger", icon: AlertCircle },
  unread: { text: "unread", ink: "text-sage", dot: "bg-sage", icon: Check },
  working: { text: "executing", ink: "text-blue", dot: "bg-blue", icon: LoaderCircle },
  idle: { text: "idle", ink: "text-muted", dot: "", icon: Circle },
} as const;
export const groupPriority = ["attention", "failed", "unread", "working"] as const;
