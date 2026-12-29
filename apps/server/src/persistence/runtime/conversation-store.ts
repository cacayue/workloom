import { toolSummary } from "./tool-summary.ts";
import type { ThreadToolCall } from "@workloom/contracts";
import { rememberDeletion } from "./deletion-evidence.ts";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import type { ConversationStore, MessageRecord } from "../../shared/ports/conversation.ts";
import { withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import { threads, threadClocks, attempts, runs, threadEvents, conversationTools as tools, conversationMessages as messages, conversationDeletions as deletions } from "./schema.ts";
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
  const blocked = (threadId: string) => !!deletion(db, threadId).get();
  return {
    blocked,
    tool: (threadId, attemptId, call, recovered) => withWriteTx(db, tx => { writeTool(tx, threadId, attemptId, call, undefined, recovered); }),
    tools(threadId, attemptIds) {
      if (!attemptIds.length || blocked(threadId)) return [];
      return db.select({ attemptId: tools.attemptId, toolCallId: tools.toolId, providerTurnId: tools.turn, name: tools.name, status: tools.status, summary: tools.summary })
        .from(tools).innerJoin(attempts, eq(tools.attemptId, attempts.id)).innerJoin(runs, eq(attempts.runId, runs.id))
        .where(and(eq(runs.threadId, threadId), inArray(tools.attemptId, attemptIds))).orderBy(sql`${tools}.rowid`).all()
        .map(({ summary, ...call }) => ({ ...call, ...summary }));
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

export function writeTool(tx: WriteTxDb, threadId: string, attemptId: string, call: ThreadToolCall, importBatch?: string, recovered: readonly string[] = []) {
  if (deletion(tx, threadId).get()) return;
  const owner = tx.select({ turnId: attempts.providerTurnId }).from(attempts).innerJoin(runs, eq(attempts.runId, runs.id))
    .where(and(eq(attempts.id, attemptId), eq(runs.threadId, threadId))).get();
  if (!owner || (owner.turnId && owner.turnId !== call.providerTurnId)) throw new Error("Tool owner mismatch");
  const { toolCallId: toolId, providerTurnId: turn, status } = call;
  const name = call.actionKind === "command" ? "command" : /^[A-Za-z0-9_.:-]{1,128}$/.test(call.name) ? call.name : call.actionKind ?? "other";
  if (recovered.length) {
    tx.update(tools).set({ summary: sql`json_set(coalesce(${tools.summary}, '{}'), '$.readRecovered', json('true'))` })
      .where(and(eq(tools.attemptId, attemptId), eq(tools.turn, turn), eq(tools.status, "failed"),
        importBatch ? eq(tools.importBatch, importBatch) : sql`${tools.importBatch} is null`,
        inArray(tools.toolId, recovered))).run();
  }
  const summary = toolSummary(call);
  const insert = tx.insert(tools).values({ attemptId, toolId, turn, name, status, summary, importBatch: importBatch ?? null });
  if (importBatch) return insert.onConflictDoNothing().run().changes;
  insert.onConflictDoUpdate({
    target: [tools.attemptId, tools.toolId], set: {
      status, importBatch: null,
      summary: sql`json_patch(coalesce(${tools.summary}, '{}'), ${JSON.stringify(summary)})`,
    }, where: eq(tools.status, "running"),
  }).run();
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
