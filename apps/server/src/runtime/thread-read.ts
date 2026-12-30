import { recordedHistory } from "./record-history.ts";
import { withChildRequests } from "./child-decisions.ts";
import type { ThreadHistoryEntry, ThreadId, ThreadProviderBinding, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";

type HistoryWindow = { limit: number; offset?: number; details?: boolean };

// Project the source on demand. A branch never owns copies of its parent's records.
export function readBranchHistory(store: ThreadReadStore, boundary: { sourceId: string; runId: string; maxEventRowId: number }) {
  const { sourceId, runId, maxEventRowId } = boundary;
  const source = store.snapshot(sourceId);
  const end = source?.runs.findIndex(run => run.id === runId) ?? -1;
  const allowed = store.history.authorizedInputIdsThrough?.(sourceId, { maxEventRowId, excludeDelegationResults: true })?.allowedInputIds;
  if (!source || end < 0 || !allowed || !store.records) return;
  const runs = source.runs.slice(0, end + 1);
  const byRun = new Map(runs.map(run => [run.id, { inputs: [] as string[], answers: [] as string[] }]));
  const rootRuns = new Map(runs.map(run => [run.inputId, run.id]));
  for (const input of source.inputs ?? []) {
    if (!allowed.has(input.id) || input.status !== "dispatched") continue;
    const runId = rootRuns.get(input.id) ?? (input.deliveryMode === "steer" && input.targetRunId);
    if (runId) byRun.get(runId)?.inputs.push(input.prompt);
  }
  const turns = new Map(source.attempts.filter(a => byRun.has(a.runId)).map(a => [a.id, a.runId]));
  for (const row of store.records.read(sourceId, [...turns.keys()], maxEventRowId)) {
    if (row.kind === "answer" || row.kind === "unknown") byRun.get(turns.get(row.attemptId)!)?.answers.push(row.body);
  }
  const messages = [...byRun.values()].flatMap(({ inputs, answers }) => [
    ...inputs.map(text => ({ role: "user" as const, text })),
    ...answers.map(text => ({ role: "assistant" as const, text })),
  ]);
  return { messages, incomplete: [...byRun.values()].some(row => !row.inputs.length || !row.answers.length) };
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
          { binding, status: "unavailable", message: "Local history unavailable" });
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
