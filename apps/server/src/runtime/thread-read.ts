import type { ThreadHistoryEntry, ThreadId, ThreadProviderBinding, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { ThreadReadStore } from "./runtime-ports.ts";

type HistoryValue = Extract<ThreadHistoryEntry, { status: "available" }>["value"];

export function createThreadRead(
  store: ThreadReadStore,
  readHistory: (binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal) => Promise<HistoryValue | null>,
  listPendingRequests: (id: ThreadId) => ThreadSnapshotWithHistory["pendingRequests"] = () => [],
) {
  return {
    list: store.list,
    changes: store.changes,
    async snapshot(threadId: ThreadId, includeHistory = false, signal?: AbortSignal): Promise<ThreadSnapshotWithHistory | null> {
      const snapshot = store.snapshot(threadId);
      if (!snapshot) return null;
      if (!includeHistory || signal?.aborted) return { ...snapshot, pendingRequests: listPendingRequests(threadId), history: null };
      const history = await Promise.all(snapshot.bindings.map(async binding => {
        try {
          const value = await readHistory(binding, threadId, signal);
          if (value != null) return { binding, status: "available" as const, value };
          return { binding, status: "unavailable" as const, message: "Native history unavailable" };
        } catch (error) {
          return { binding, status: "unavailable" as const, message: error instanceof Error ? error.message : String(error) };
        }
      }));
      return { ...snapshot, pendingRequests: listPendingRequests(threadId), history };
    },
  };
}
