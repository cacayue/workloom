import { answerCitationSource } from "../shared/citation-source.ts";
import type { ThreadHistoryEntry, ThreadHistoryMessage, ThreadProviderBinding, ThreadSnapshot } from "@workloom/contracts";
import type { ConversationStore } from "../shared/ports/conversation.ts";

export function recordedHistory(store: ConversationStore, snapshot: Omit<ThreadSnapshot, "pendingRequests">, binding: ThreadProviderBinding): ThreadHistoryEntry | undefined {
  const attempts = snapshot.attempts.filter(a => a.instanceId === binding.instanceId && a.providerThreadId === binding.providerThreadId);
  const ids = attempts.map(a => a.id);
  const rows = store.read(snapshot.thread.id, ids);
  const toolCalls = store.tools(snapshot.thread.id, ids, snapshot.throughSeq);
  if (!rows.length && !toolCalls.length) return;
  const conflicts = rows.filter(row => row.integrity === "conflict").map(row => ({
    messageId: row.id, attemptId: row.attemptId, nativeId: row.nativeId, source: row.source,
    reason: row.source.startsWith("weak") ? "weak_identity" as const : "version_mismatch" as const,
  }));
  const messages: ThreadHistoryMessage[] = [];
  const inputs = snapshot.inputs ?? [];
  const sent = new Set<string>();
  for (const attempt of attempts) {
    if (attempt.native.kind === "unobserved") continue;
    const providerTurnId = attempt.native.turnId;
    const run = snapshot.runs.find(r => r.id === attempt.runId);
    const events: { at: string; message: ThreadHistoryMessage }[] = [];
    for (const input of inputs) {
      if (sent.has(input.id) || input.status !== "dispatched" ||
          (input.id !== run?.inputId && !(input.deliveryMode === "steer" && input.targetRunId === run?.id))) continue;
      sent.add(input.id);
      events.push({ at: input.updatedAt, message: { attemptId: attempt.id, messageId: input.id, role: "user", providerTurnId,
        ...(input.citationSource && { citationSource: input.citationSource }), text: input.prompt, ...(input.attachments.length && { attachments: input.attachments }) } });
    }
    for (const row of rows) {
      if (row.attemptId !== attempt.id || row.integrity === "conflict") continue;
      const citationSource = run && answerCitationSource(row, run, attempt.native.kind === "terminal");
      events.push({ at: row.startedAt, message: { attemptId: attempt.id, messageId: row.id, role: "assistant", providerTurnId,
        ...(citationSource && { citationSource }), source: row.source, ...(row.importBatch && { importBatch: row.importBatch }),
        text: row.body, revision: row.version, complete: row.integrity === "confirmed", stage: row.kind } });
    }
    messages.push(...events.sort((a,b) => a.at.localeCompare(b.at)).map(entry => entry.message));
  }
  return { binding, status: "available", value: {
    threadId: snapshot.thread.id, providerThreadId: binding.providerThreadId, capturedAt: new Date().toISOString(),
    title: snapshot.thread.title, ...(conflicts.length && { conflicts }), latestTurn: null, messages, toolCalls, pendingRequests: [],
  } };
}
