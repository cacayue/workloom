import { answerCitationSource } from "../shared/citation-source.ts";
import type { ThreadHistoryEntry, ThreadHistoryMessage, ThreadProviderBinding, ThreadSnapshot } from "@workloom/contracts";
import type { ConversationStore } from "../shared/ports/conversation.ts";

export function missingRecordedMessages(expected: readonly string[], rows: ReturnType<ConversationStore["read"]>) {
  const visible = new Set(rows.map(row => row.id));
  return expected.filter(id => !visible.has(id));
}

export function hasMissingTurnMessage(missing: readonly string[], attemptId: string, providerTurnId: string) {
  // Live message IDs encode [attempt, native turn, message]. A legacy
  // opaque anchor cannot assign a missing body to a specific turn.
  const turnPrefix = JSON.stringify([attemptId, providerTurnId]).slice(0, -1) + ",";
  return missing.some(id => id.startsWith(turnPrefix));
}

export function recordedHistory(store: ConversationStore, snapshot: Omit<ThreadSnapshot, "pendingRequests">, binding: ThreadProviderBinding): ThreadHistoryEntry {
  const attempts = snapshot.attempts.filter(a => a.instanceId === binding.instanceId && a.providerThreadId === binding.providerThreadId);
  const ids = attempts.map(a => a.id);
  let rows: ReturnType<ConversationStore["read"]>;
  let toolCalls: ReturnType<ConversationStore["tools"]>;
  try {
    rows = store.read(snapshot.thread.id, ids);
    toolCalls = store.tools(snapshot.thread.id, ids, snapshot.throughSeq);
  } catch {
    return { binding, status: "unavailable", reason: "read_failed", message: "Local history unavailable" };
  }
  const conflicts = rows.filter(row => row.integrity === "conflict").map(row => ({
    messageId: row.id, attemptId: row.attemptId, nativeId: row.nativeId, source: row.source,
    reason: row.source.startsWith("weak") ? "weak_identity" as const : "version_mismatch" as const,
  }));
  const expected = [...new Set(attempts.map(attempt => attempt.runId))].flatMap(runId =>
    (snapshot.timelineByRun?.[runId] ?? []).filter(item => item.kind === "assistant_message").map(item => item.refId));
  const missing = missingRecordedMessages(expected, rows);
  const gaps = attempts.flatMap(attempt =>
    attempt.native.kind !== "unobserved" && hasMissingTurnMessage(missing, attempt.id, attempt.native.turnId)
      ? [{ attemptId: attempt.id, providerTurnId: attempt.native.turnId, reason: "record_missing" as const }] : []);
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
      if (row.attemptId !== attempt.id || row.turn !== providerTurnId || row.integrity === "conflict") continue;
      const citationSource = run && answerCitationSource(row, run, attempt.native.kind === "terminal");
      events.push({ at: row.startedAt, message: { attemptId: attempt.id, messageId: row.id, role: "assistant", providerTurnId,
        ...(citationSource && { citationSource }), source: row.source, ...(row.importBatch && { importBatch: row.importBatch }),
        text: row.body, revision: row.version, complete: row.integrity === "confirmed", stage: row.kind } });
    }
    messages.push(...events.sort((a,b) => a.at.localeCompare(b.at)).map(entry => entry.message));
  }
  return { binding, status: "available", value: {
    threadId: snapshot.thread.id, providerThreadId: binding.providerThreadId, capturedAt: new Date().toISOString(),
    title: snapshot.thread.title, ...(conflicts.length && { conflicts }), ...(gaps.length && { gaps }), latestTurn: null, messages, toolCalls, pendingRequests: [],
  } };
}
