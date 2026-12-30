import { executionStatement } from "./execution-statements.ts";
import { executionCursor, executionWrite, journalTool, projectRecoveredReads, recordExecutionEvidence, toolsThrough } from "./execution-outcome-store.ts";
import type { ReadOutcomes } from "../../shared/read-outcomes.ts";
import { toolSummary } from "./tool-summary.ts";
import type { ExecutionScope, ThreadToolCall } from "@workloom/contracts";
import { rememberDeletion } from "./deletion-evidence.ts";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import type { ConversationStore, MessageRecord } from "../../shared/ports/conversation.ts";
import { withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import { threads, threadClocks, attempts, runs, threadEvents, conversationMessages as messages, conversationDeletions as deletions } from "./schema.ts";
import { appendThreadEvent, timelineProjection } from "./thread-events.ts";

// Group before applying the cutoff: a later confirmation invalidates the earlier version.
export function messageCutoff(threadId: string, maxEventRowId?: number) {
  return maxEventRowId === undefined ? undefined : and(eq(messages.integrity, "confirmed"),
    sql`${messages.id} in (select json_extract(e.payload_json, '$.item.refId') from ${threadEvents} e where e.thread_id = ${threadId}
      and e.event_type = 'timelineItemRecorded' and json_extract(e.payload_json, '$.item.kind') = 'assistant_message'
      group by json_extract(e.payload_json, '$.item.refId') having max(e.rowid) < ${maxEventRowId})`);
}

function deletion(db: SqliteDb, id: string | typeof threads.id) {
  return db.select({ state: deletions.state }).from(deletions).where(eq(deletions.threadId, id));
}

export function createThreadCursor(db: SqliteDb) {
  const cursor = db.select({ seq: threadClocks.highWater }).from(threads)
    .leftJoin(threadClocks, eq(threadClocks.threadId, threads.id))
    .where(and(eq(threads.id, sql.placeholder("id")), notExists(deletion(db, threads.id)))).prepare();
  return (id: string) => {
    const row = cursor.get({ id });
    return row && (row.seq ?? 0);
  };
}

export function createConversationStore(db: SqliteDb): ConversationStore {
  const blocked = (threadId: string) => !!executionStatement(db, "SELECT 1 FROM conversation_deletions WHERE thread_id=?").get(threadId);
  return {
    blocked,
    tool: (threadId, attemptId, call, reads, at = new Date().toISOString()) => {
      const committed = withWriteTx(db, tx => executionWrite(tx, () => {
        const owner = writeTool(tx, threadId, attemptId, call);
        if (!owner) return;
        const seq = appendThreadEvent(tx, threadId, { kind: "historyChanged", executionRunId: owner.runId }, at);
        journalTool(tx, attemptId, call.toolCallId, seq);
        return recordReadOutcome(tx, reads, { threadId, runId: owner.runId, attemptId, providerTurnId: call.providerTurnId }, call, at, seq);
      }));
      committed?.();
    },
    tools(threadId, attemptIds, throughSeq = executionCursor(db, threadId)) {
      return blocked(threadId) ? [] : toolsThrough(db, threadId, attemptIds, throughSeq);
    },
    mark: (threadId, state, at) => withWriteTx(db, tx => {
      tx.insert(deletions).values({ threadId, state, at }).onConflictDoUpdate({
        target: deletions.threadId, set: { state, at }, where: eq(deletions.state, "cleaning"),
      }).run();
      rememberDeletion(tx, [threadId]);
    }),
    read(threadId, attemptIds, maxEventRowId) {
      if (!attemptIds.length || blocked(threadId)) return [];
      return db.select().from(messages).where(and(eq(messages.threadId, threadId),
        inArray(messages.attemptId, attemptIds),
        messageCutoff(threadId, maxEventRowId))).orderBy(messages.orderSeq).all();
    },
    record: (input, settled) => withWriteTx(db, tx => writeMessage(tx, input, settled)),
  };
}

export function recordReadOutcome(
  tx: WriteTxDb, reads: ReadOutcomes | undefined, scope: ExecutionScope, call: ThreadToolCall, at: string, seq: number, order?: number,
) {
  const outcome = reads?.prepare(scope, call, at, order);
  if (!outcome) return;
  recordExecutionEvidence(tx, outcome.goal, outcome.observation, seq);
  projectRecoveredReads(tx, scope, outcome.recovered, seq);
  return outcome.committed;
}

export function writeTool(tx: WriteTxDb, threadId: string, attemptId: string, call: ThreadToolCall, importBatch?: string) {
  if (executionStatement(tx, "SELECT 1 FROM conversation_deletions WHERE thread_id=?").get(threadId)) return;
  const owner = executionStatement(tx, `SELECT a.provider_turn_id AS turnId, a.run_id AS runId
    FROM attempts a JOIN runs r ON r.id=a.run_id WHERE a.id=? AND r.thread_id=?`).get(attemptId, threadId);
  if (typeof owner?.runId !== "string" || (owner.turnId && owner.turnId !== call.providerTurnId)) throw new Error("Tool owner mismatch");
  const { toolCallId: toolId, providerTurnId: turn, status } = call;
  const name = call.actionKind === "command" ? "command" : /^[A-Za-z0-9_.:-]{1,128}$/.test(call.name) ? call.name : call.actionKind ?? "other";
  const summary = JSON.stringify(toolSummary(call));
  const insert = `INSERT INTO conversation_tools(attempt_id,tool_id,turn,name,status,summary,import_batch) VALUES (?,?,?,?,?,?,?)`;
  const result = executionStatement(tx, importBatch ? insert + " ON CONFLICT DO NOTHING" : insert + `
    ON CONFLICT(attempt_id,tool_id) DO UPDATE SET
      status=excluded.status, summary=json_patch(coalesce(conversation_tools.summary,'{}'),excluded.summary)
    WHERE conversation_tools.status='running' AND conversation_tools.turn=excluded.turn
      AND conversation_tools.import_batch IS NULL AND (conversation_tools.status IS NOT excluded.status
        OR conversation_tools.summary IS NOT json_patch(coalesce(conversation_tools.summary,'{}'),excluded.summary))`)
    .run(attemptId, toolId, turn, name, status, summary, importBatch ?? null);
  return result.changes ? { runId: owner.runId } : undefined;
}

export function writeMessage(tx: WriteTxDb, input: MessageRecord, settled?: Parameters<ConversationStore["record"]>[1], importBatch?: string) {
  const { id, threadId, attemptId, turn, nativeId, kind, integrity, version, body, source, startedAt, updatedAt } = input;
  if (deletion(tx, threadId).get()) return "deleted" as const;
  const owner = tx.select({ runId: runs.id, turnId: attempts.providerTurnId,
    session: attempts.providerSessionId, nativeThread: attempts.providerThreadId, outcome: attempts.nativeOutcome }).from(attempts)
    .innerJoin(runs, eq(attempts.runId, runs.id))
    .where(and(eq(runs.threadId, threadId), eq(attempts.id, attemptId))).get();
  if (settled && (!owner?.outcome || owner.runId !== settled.runId || owner.turnId !== turn ||
      owner.session !== settled.providerSessionId || owner.nativeThread !== settled.providerThreadId)) return "ignored" as const;
  if (!owner || (owner.turnId && owner.turnId !== turn)) throw new Error("Message owner mismatch");
  if (!body || !Number.isSafeInteger(version) || version < 1) return "ignored" as const;
  const old = tx.select().from(messages).where(eq(messages.id, id)).get();
  const row = { importBatch: importBatch ?? null, importedVersion: importBatch ? version : null, id, threadId, attemptId, turn, nativeId, kind, integrity, version, body, source, startedAt, updatedAt };
  if (old) {
    if (old.attemptId !== attemptId || old.turn !== turn || old.nativeId !== nativeId) throw new Error("Message identity mismatch");
    const strongMatch = !old.source.startsWith("weak") && !source.startsWith("weak") &&
      old.kind === kind && old.version === version;
    if ((old.source === source || strongMatch) && old.body === body && old.integrity === integrity) return "ignored" as const;
    if (old.integrity !== "partial" || source !== old.source || (importBatch && old.importBatch !== importBatch)) {
      if (integrity !== "confirmed") return "ignored" as const;
      const duplicate = tx.select({ id: messages.id }).from(messages).where(and(
        eq(messages.attemptId, attemptId), eq(messages.nativeId, nativeId), eq(messages.source, source),
        eq(messages.version, version), eq(messages.integrity, "conflict"), eq(messages.body, body),
      )).get();
      if (!duplicate) tx.insert(messages).values({ ...row, id: randomUUID(), integrity: "conflict" }).run();
      return "conflict" as const;
    }
    if (version <= old.version) return "ignored" as const;
    tx.update(messages).set({ body, version, integrity, updatedAt, kind }).where(eq(messages.id, id)).run();
  } else tx.insert(messages).values(row).run();
  if (integrity === "confirmed") {
    const runId = owner.runId;
    const items = timelineProjection(tx, threadId, runId)[runId];
    const previous = items && [...items.values()].find(item => item.kind === "assistant_message" && item.refId === id);
    appendThreadEvent(tx, threadId, { kind: "timelineItemRecorded", runId, item: {
      kind: "assistant_message", refId: id, startedAt, finishedAt: updatedAt, seq: previous?.seq ?? (items?.size ?? 0) + 1,
    } }, updatedAt);
  }
  return "accepted" as const;
}
