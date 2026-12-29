import type { ProviderSessionEvent } from "@workloom/provider-core";
import type { MessageRecord, ConversationStore } from "../shared/ports/conversation.ts";
import type { ActiveAttempt } from "./attempt-state.ts";

type Update = Extract<ProviderSessionEvent, { type: "message.updated" }>;
export interface PendingMessage {
  record: MessageRecord;
  savedAt: number;
}

// Drivers publish cumulative visible text, never raw packets or reasoning.
export function recordMessage(store: ConversationStore, active: Pick<ActiveAttempt, "threadId" | "attemptId" | "providerSessionId" | "messages">, event: Update, settled = false): Update | null {
  const m = { ...event.message, ...event.lifecycle };
  if (m.role !== "assistant" || m.providerTurnId !== event.providerTurnId || !m.text ||
      event.providerSessionId !== active.providerSessionId) return null;
  const id = JSON.stringify([active.attemptId, event.providerTurnId, m.messageId]);
  if (store.blocked(active.threadId)) return null;
  const pending = active.messages ??= new Map<string, PendingMessage>();
  const previous = pending.get(id);
  const old = previous?.record ?? (settled ? store.read(active.threadId, [active.attemptId]).find(row => row.id === id) : undefined);
  const version = m.revision ?? (old?.version ?? 0) + 1;
  if (old && version <= old.version) return null;
  if (old && old.body === m.text && (old.integrity === "confirmed" || !m.complete)) {
    if (old.integrity === "partial" && m.revision !== undefined) old.version = version;
    return null;
  }
  const record: MessageRecord = {
    id, attemptId: active.attemptId, threadId: active.threadId, nativeId: m.messageId,
    turn: event.providerTurnId, kind: m.stage ?? "unknown", source: m.weakId ? "weak-live" : "live",
    integrity: m.complete ? "confirmed" : "partial", body: m.text, version,
    startedAt: old?.startedAt ?? event.at, updatedAt: event.at,
  };
  const now = performance.now();
  const checkpoint = !previous || m.complete || now - previous.savedAt >= 500;
  if (checkpoint && store.record(record, settled ? event : undefined) !== "accepted") return null;
  if (old?.integrity === "confirmed") return null;
  pending.set(id, { record, savedAt: checkpoint ? now : previous.savedAt });
  const { type, threadId, runId, attemptId, providerTurnId, providerThreadId, providerSessionId, at } = event;
  return { type, threadId, runId, attemptId, providerTurnId, providerThreadId, providerSessionId, at, message: { messageId: id, providerTurnId: record.turn, role: "assistant", text: record.body,
    stage: record.kind, revision: version, complete: record.integrity === "confirmed" } };
}
