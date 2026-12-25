import { recordedHistory } from "./record-history.ts";
import { withChildRequests } from "./child-decisions.ts";
import type { ThreadHistoryEntry, ThreadId, ThreadProviderBinding, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";

type HistoryWindow = { limit: number; offset?: number; details?: boolean };

export function createThreadRead(
  store: ThreadReadStore,
  listPendingRequests: (id: ThreadId) => ThreadSnapshotWithHistory["pendingRequests"] = () => [],
  threadCounts = (id: ThreadId) => ({ pendingRequestCount: listPendingRequests(id).length }),
) {
  return {
    list: (input: Parameters<typeof store.list>[0]) => store.list(input).map(row => ({ ...row, ...threadCounts(row.id) })),
    changes: store.changes,
    blocked: (id: ThreadId) => store.records?.blocked(id) ?? false,
    async snapshot(threadId: ThreadId, includeHistory = false, signal?: AbortSignal, window?: HistoryWindow): Promise<ThreadSnapshotWithHistory | null> {
      const snapshot = store.snapshot(threadId, includeHistory ? window : undefined);
      if (!snapshot) return null;
      const pendingState = () => {
        const pendingRequests = listPendingRequests(threadId);
        const delegations = snapshot.delegations && withChildRequests(snapshot.delegations, listPendingRequests);
        const childCount = delegations?.items.reduce((n, row) => n + (row.pendingRequests?.length ?? 0), 0) ?? 0;
        return { pendingRequests, ...(delegations && { delegations }),
          thread: { ...snapshot.thread, pendingRequestCount: pendingRequests.length + childCount } };
      };
      if (!includeHistory || signal?.aborted) return { ...snapshot, ...pendingState(), history: null };
      // Preserve historical native sessions from prior Attempts even when (threadId, instanceId)
      // has since been rebound to a newer native session (F1-B / G1).
      const historyBindings: ThreadProviderBinding[] = [];
      const seenBindings = new Set<string>();
      const pushBinding = (binding: ThreadProviderBinding) => {
        const key = `${binding.instanceId}\0${binding.providerThreadId}`;
        if (seenBindings.has(key)) return;
        seenBindings.add(key);
        historyBindings.push(binding);
      };
      for (const attempt of snapshot.attempts) {
        pushBinding({ instanceId: attempt.instanceId, providerThreadId: attempt.providerThreadId });
      }
      if (!window || !snapshot.totalRuns) for (const binding of snapshot.bindings) {
        pushBinding(binding);
      }
      const history: ThreadHistoryEntry[] = historyBindings.map(binding =>
        (store.records && recordedHistory(store.records, snapshot, binding)) ??
        { binding, status: "unavailable", message: "Local history unavailable" });
      history.push(...store.imports?.external(threadId) ?? []);
      return { ...snapshot, ...pendingState(), history };
    },
  };
}
