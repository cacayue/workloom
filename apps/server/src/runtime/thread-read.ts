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
          if (value != null) {
            const inputs = snapshot.inputs ?? [];
            const byMessage = new Map<string, typeof inputs[number]>();
            for (const attempt of snapshot.attempts) {
              if (attempt.instanceId !== binding.instanceId || attempt.providerThreadId !== binding.providerThreadId || attempt.native.kind === "unobserved") continue;
              const turnId = attempt.native.turnId;
              const run = snapshot.runs.find(item => item.id === attempt.runId);
              const first = inputs.find(item => item.id === run?.inputId);
              if (!first) continue;
              const steers = inputs.filter(item => item.id !== first.id && item.targetRunId === run?.id && item.status === "dispatched" && item.deliveryMode === "steer")
                .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
              const sent = [first, ...steers];
              const messages = value.messages.filter(item => item.role === "user" && item.providerTurnId === turnId);
              if (messages.length !== sent.length) continue;
              messages.forEach((message, index) => {
                if (sent[index]?.attachments.length) byMessage.set(message.messageId, sent[index]!);
              });
            }
            return { binding, status: "available" as const, value: { ...value, messages: value.messages.map(message => {
              const input = byMessage.get(message.messageId);
              return input ? { ...message, text: input.prompt, attachments: input.attachments } : message;
            }) } };
          }
          return { binding, status: "unavailable" as const, message: "Native history unavailable" };
        } catch (error) {
          return { binding, status: "unavailable" as const, message: error instanceof Error ? error.message : String(error) };
        }
      }));
      return { ...snapshot, pendingRequests: listPendingRequests(threadId), history };
    },
  };
}
