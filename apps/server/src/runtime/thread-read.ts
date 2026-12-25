import { recordedHistory } from "./record-history.ts";
import { withChildRequests } from "./child-decisions.ts";
import type { ThreadHistoryEntry, ThreadId, ThreadProviderBinding, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";

import { windowTranscript, type HistoryWindow } from "./thread-history-window.ts";

function groupBy<T, K>(items: readonly T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item), group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

type HistoryValue = Extract<ThreadHistoryEntry, { status: "available" }>["value"];

export function createThreadRead(
  store: ThreadReadStore,
  readHistory: (binding: ThreadProviderBinding, threadId: ThreadId, signal?: AbortSignal, cwd?: string) => Promise<HistoryValue | null>,
  listPendingRequests: (id: ThreadId) => ThreadSnapshotWithHistory["pendingRequests"] = () => [],
  threadCounts = (id: ThreadId) => ({ pendingRequestCount: listPendingRequests(id).length }),
) {
  return {
    list: (input: Parameters<typeof store.list>[0]) => store.list(input).map(row => ({ ...row, ...threadCounts(row.id) })),
    changes: store.changes,
    blocked: (id: ThreadId) => store.records?.blocked(id) ?? false,
    async snapshot(threadId: ThreadId, includeHistory = false, signal?: AbortSignal, window?: HistoryWindow): Promise<ThreadSnapshotWithHistory | null> {
      const snapshot = store.snapshot(threadId);
      if (!snapshot) return null;
      const pendingState = () => {
        const pendingRequests = listPendingRequests(threadId);
        const delegations = snapshot.delegations && withChildRequests(snapshot.delegations, listPendingRequests);
        const childCount = delegations?.items.reduce((n, row) => n + (row.pendingRequests?.length ?? 0), 0) ?? 0;
        return { pendingRequests, ...(delegations && { delegations }),
          thread: { ...snapshot.thread, pendingRequestCount: pendingRequests.length + childCount } };
      };
      if (!includeHistory || signal?.aborted) return { ...snapshot, ...pendingState(), history: null };
      const runById = new Map(snapshot.runs.map(run => [run.id, run]));
      const inputById = new Map(snapshot.inputs?.map(input => [input.id, input]));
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
      for (const binding of snapshot.bindings) {
        pushBinding(binding);
      }
      const history = await Promise.all(historyBindings.map(async binding => {
        try {
          const local = store.records && recordedHistory(store.records, snapshot, binding);
          if (local) return local;
          const attempt = snapshot.attempts.findLast(a => a.instanceId === binding.instanceId && a.providerThreadId === binding.providerThreadId);
          const matchedCwd = attempt && runById.get(attempt.runId)?.firstContext?.policy.cwd;
          const value = await readHistory(binding, threadId, signal, matchedCwd);
          if (value?.threadId === threadId && value.providerThreadId === binding.providerThreadId) {
            const inputs = snapshot.inputs ?? [];
            const byMessage = new Map<typeof value.messages[number], typeof inputs[number]>();
            const turns = groupBy(value.messages.filter(m => m.role === "user"), m => m.providerTurnId);
            const steersByRun = groupBy(inputs.filter(i => i.status === "dispatched" && i.deliveryMode === "steer"), i => i.targetRunId);
            for (const attempt of snapshot.attempts) {
              if (attempt.instanceId !== binding.instanceId || attempt.providerThreadId !== binding.providerThreadId || attempt.native.kind === "unobserved") continue;
              const turnId = attempt.native.turnId;
              const run = runById.get(attempt.runId);
              const first = run && inputById.get(run.inputId);
              if (!first) continue;
              const steers = (steersByRun.get(attempt.runId) ?? []).filter(item => item.id !== first.id)
                .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
              const sent = [first, ...steers];
              const messages = turns.get(turnId) ?? [];
              if (messages.length !== sent.length) continue;
              messages.forEach((message, index) => {
                // Native logs can truncate Host instructions inside the user message.
                const input = sent[index];
                if (input && (input.sourceKind === "user" || input.attachments.length)) byMessage.set(message, input);
              });
            }
            return { binding, status: "available" as const, value: { ...value, messages: value.messages.map(message => {
              const input = byMessage.get(message);
              return input ? { ...message, text: input.prompt, ...(input.attachments.length && { attachments: input.attachments }) } : message;
            }) } };
          }
          return { binding, status: "unavailable" as const, message: "Native history unavailable" };
        } catch (error) {
          return { binding, status: "unavailable" as const, message: error instanceof Error ? error.message : String(error) };
        }
      }));
      const result = { ...snapshot, ...pendingState(), history };
      return window ? windowTranscript(result, window) : result;
    },
  };
}
