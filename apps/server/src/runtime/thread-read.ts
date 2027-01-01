import { recordedHistory } from "./record-history.ts";
import { withChildRequests } from "./child-decisions.ts";
import type { ThreadChange, ThreadHistoryEntry, ThreadId, ThreadProviderBinding, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { ThreadReadStore, WorkspaceStore } from "../shared/ports/runtime-stores.ts";

type HistoryWindow = { limit: number; offset?: number; details?: boolean };

export function linkedThread(change: ThreadChange) {
  if (change.kind === "delegationUpdated") return change.delegation.childThreadId;
  if (change.kind !== "systemMarkerRecorded") return;
  if (change.marker.markerKind === "branchOrigin") return change.marker.threadId;
  if (change.marker.markerKind === "branchCreated") return change.marker.childThreadId;
}

// Read the child alone. Source access controls the link, not the child's model or policy.
export function projectBranchLinks(
  snapshot: ThreadSnapshotWithHistory,
  visible: (id: ThreadId) => boolean,
  hasSourceRun: WorkspaceStore["hasSourceRun"],
): ThreadSnapshotWithHistory {
  const markers = snapshot.systemMarkers;
  if (!markers) return snapshot;
  const origins = markers.flatMap(({ marker }) => marker.markerKind === "branchOrigin" ? [marker] : []);
  const origin = origins.length === 1 ? origins[0] : undefined;
  const systemMarkers = markers.filter(({ marker }) => {
    if (marker.markerKind === "branchCreated") return visible(marker.childThreadId);
    if (marker.markerKind !== "branchOrigin") return true;
    return marker === origin && visible(marker.threadId) && hasSourceRun(marker.threadId, marker.runId);
  });
  if (!origin) return systemMarkers.length === markers.length ? snapshot : { ...snapshot, systemMarkers };
  const { runtimeMode, interactionMode } = origin.policy;
  return {
    ...snapshot, systemMarkers,
    branchDefaults: { selection: origin.selection, policy: {
      ...(runtimeMode !== undefined && { runtimeMode }), ...(interactionMode !== undefined && { interactionMode }),
    } },
  };
}

export function createThreadRead(
  store: ThreadReadStore,
  listPendingRequests: (id: ThreadId) => ThreadSnapshotWithHistory["pendingRequests"] = () => [],
  threadCounts = (id: ThreadId) => ({ pendingRequestCount: listPendingRequests(id).length }),
  threadCountsBatch?: (ids: readonly ThreadId[]) => Map<ThreadId, { pendingRequestCount: number; activeDelegationCount?: number }>,
) {
  return {
    list: (input: Parameters<typeof store.list>[0]) => {
      const rows = store.list(input);
      if (!rows.length) return [];
      if (threadCountsBatch) {
        const counts = threadCountsBatch(rows.map(row => row.id));
        return rows.map(row => ({ ...row, ...counts.get(row.id) }));
      }
      return rows.map(row => ({ ...row, ...threadCounts(row.id) }));
    },
    changes: store.changes,
    executionOutcomes: (threadId: ThreadId, runId: string) => store.executionOutcomes?.(threadId, runId) ?? null,
    blocked: (id: ThreadId) => store.records?.blocked(id) ?? false,
    async snapshot(threadId: ThreadId, includeHistory = false, signal?: AbortSignal, window?: HistoryWindow): Promise<ThreadSnapshotWithHistory | null> {
      const read = () => {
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
          { binding, status: "unavailable", reason: "store_unavailable", message: "Local history unavailable" });
        // External messages precede Run zero. Batch controls remain available on every page.
        const imports = store.imports?.history(threadId, !snapshot.runsOffset || !snapshot.totalRuns);
        if (imports) history.push(...imports.entries);
        return { ...snapshot, ...pendingState(), history,
          ...(imports?.batches.length && { importBatches: imports.batches }) };
      };
      return store.withSnapshotRead ? store.withSnapshotRead(read) : read();
    },
  };
}
