import type { AttemptTrace, TraceQuery } from "@workloom/contracts";
import { and, desc, eq, or, sql } from "drizzle-orm";
import type { ConversationStore } from "../../shared/ports/conversation.ts";
import { HandoffError } from "../../shared/ports/handoff.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { SqliteDb } from "../sqlite.ts";
import { handoffPosition, handoffsForAttempt } from "./handoff-store.ts";
import { attempts, conversationMessages, delegations, runs, threadEvents, threadInputs, threads } from "./schema.ts";
import { requestDecisionProjection } from "./thread-events.ts";
import { authorizedReferenceCutoff } from "./thread-reference.ts";

function unavailable(): never {
  throw new RuntimeError("Thread:NotFound");
}

// The local owner may inspect an attempt. A stored reference conveys only the
// selected message as of its grant, never the rest of the attempt or later receipts.
export function attemptTrace(db: SqliteDb, records: ConversationStore, query: TraceQuery): AttemptTrace {
  const { threadId, projectId, attemptId, readerThreadId, message, grantInputId } = query;
  if (records.blocked(threadId) || records.blocked(readerThreadId)) unavailable();
  const owner = (id: string) => db.select({ runId: runs.id, inputId: runs.inputId })
    .from(attempts).innerJoin(runs, eq(attempts.runId, runs.id)).innerJoin(threads, eq(threads.id, runs.threadId))
    .where(and(eq(attempts.id, id), eq(runs.threadId, threadId), sql`${threads.projectId} IS ${projectId}`,
      sql`json_extract(${runs.firstContextJson}, '$.projectId') IS ${projectId}`)).get();
  const attempt = owner(attemptId);
  if (!attempt) unavailable();
  const { runId, inputId } = attempt;
  const base = { threadId, projectId, runId, attemptId };
  const local = readerThreadId === threadId;
  if (local && grantInputId) unavailable();
  if (!local) {
    if (!message || !grantInputId) unavailable();
    const reader = db.select({ projectId: threads.projectId }).from(threads).where(eq(threads.id, readerThreadId)).get();
    if (reader?.projectId !== projectId) unavailable();
    const parent = db.select({ id: delegations.parentThreadId }).from(delegations)
      .where(eq(delegations.childThreadId, threadId)).get();
    if (parent && parent.id !== readerThreadId) unavailable();
    const grant = authorizedReferenceCutoff(db, readerThreadId, threadId, grantInputId);
    if (!grant) unavailable();
    const latest = db.select({ row: sql<number>`${threadEvents}.rowid` }).from(threadEvents).where(and(
      eq(threadEvents.threadId, threadId), eq(threadEvents.runId, runId), eq(threadEvents.eventType, "timelineItemRecorded"),
      eq(sql`json_extract(${threadEvents.payloadJson}, '$.item.kind')`, "assistant_message"),
      eq(sql`json_extract(${threadEvents.payloadJson}, '$.item.refId')`, message.messageId),
    )).orderBy(desc(threadEvents.seq)).get();
    if (!latest || latest.row >= grant.maxEventRowId) unavailable();
  }

  const messages = db.select({ messageId: conversationMessages.id, version: conversationMessages.version,
    integrity: conversationMessages.integrity, kind: conversationMessages.kind, source: conversationMessages.source })
    .from(conversationMessages).where(and(eq(conversationMessages.threadId, threadId),
      eq(conversationMessages.attemptId, attemptId), message && eq(conversationMessages.id, message.messageId)))
    .orderBy(conversationMessages.orderSeq).all();
  let resolved: AttemptTrace["resolved"];
  if (message) {
    const ref = messages[0];
    if (!ref || ref.version !== message.version || ref.integrity !== "confirmed" || ref.kind === "unknown") unavailable();
    const { body, nativeId, turn } = db.select({ body: conversationMessages.body, nativeId: conversationMessages.nativeId,
      turn: conversationMessages.turn }).from(conversationMessages).where(eq(conversationMessages.id, ref.messageId)).get()!;
    if (ref.source.startsWith("weak") && db.select({ id: conversationMessages.id }).from(conversationMessages)
      .where(and(eq(conversationMessages.attemptId, attemptId), eq(conversationMessages.nativeId, nativeId),
        eq(conversationMessages.turn, turn), eq(conversationMessages.integrity, "conflict"))).get()) unavailable();
    resolved = { ...ref, body };
  }
  const response = { ...base, messages, ...(resolved && { resolved }) };
  if (!local) return response;

  const inputs = db.select({ inputId: threadInputs.id, retryOfInputId: threadInputs.retryOfInputId, status: threadInputs.status })
    .from(threadInputs).where(and(eq(threadInputs.threadId, threadId),
      or(eq(threadInputs.id, inputId), eq(threadInputs.targetRunId, runId)))).orderBy(threadInputs.position).all();
  const tools = records.tools(threadId, [attemptId]);
  const decisions = requestDecisionProjection(db, threadId, runId).filter(item => item.attemptId === attemptId);
  const canRead = (id: string, attempt: string) => id === threadId && !!owner(attempt);
  try {
    const handoffs = handoffsForAttempt(db, attemptId, canRead).map(row => ({
      ...row, position: handoffPosition(db, row.sourceAttemptId, attemptId, canRead),
    }));
    return { ...response, execution: { inputId, inputs, tools, decisions, handoffs } };
  } catch (error) {
    if (error instanceof HandoffError) unavailable();
    throw error;
  }
}
