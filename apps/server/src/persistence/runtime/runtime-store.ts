import { randomUUID } from "node:crypto";
import type { IsoDateTime, Run, ThreadChange, ThreadId } from "@workloom/contracts";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { SendCommandStore } from "../../runtime/runtime-ports.ts";
import { evaluateThreadSendBlock } from "../../runtime/send-eligibility.ts";
import { matchReceipt } from "../../runtime/send-message.ts";
import { type openRuntimeDatabase, withTransaction } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, commandReceipts, outboxDispatches, runs, threadEvents, threads } from "./schema.ts";

type Database = ReturnType<typeof openRuntimeDatabase>;

/** Append inside the caller's BEGIN IMMEDIATE transaction. Payloads are complete ThreadChange values. */
export function appendThreadEvent(db: Database, threadId: ThreadId, change: ThreadChange, at: IsoDateTime) {
  const { seq } = db.select({ seq: sql<number>`coalesce(max(${threadEvents.seq}), 0) + 1` })
    .from(threadEvents).where(eq(threadEvents.threadId, threadId)).get()!;
  db.insert(threadEvents).values({ threadId, seq, eventType: change.kind, createdAt: at,
    runId: change.kind === "runUpdated" ? change.run.id : change.kind === "attemptUpdated" ? change.attempt.runId : null,
    attemptId: change.kind === "attemptUpdated" ? change.attempt.id : null, payloadJson: JSON.stringify(change),
  }).run();
}

export function createSendCommandStore(db: Database): SendCommandStore {
  const lookup: SendCommandStore["lookup"] = ({ scope, commandId }) => {
    const row = db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, scope), eq(commandReceipts.commandId, commandId))).get();
    if (!row) return null;
    return { receipt: { scope, commandId, threadId: row.threadId, runId: row.runId, acceptedAt: row.createdAt }, payloadFingerprint: row.payloadHash };
  };
  return { lookup, accept: ({ command, payloadFingerprint, firstContext, at }) => withTransaction(db.$client, () => {
    const { scope, commandId, threadId, prompt } = command;
    const stored = lookup(command);
    if (stored) return matchReceipt(stored, threadId, payloadFingerprint);
    if (!db.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get()) {
      throw new Error(`Thread not found: ${threadId}`);
    }
    const active = db.select({ id: runs.id, status: runs.status }).from(runs)
      .where(and(eq(runs.threadId, threadId), inArray(runs.status, ["queued", "running"]))).get();
    const candidates = db.select({ attempt: attempts }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
      .where(and(eq(runs.threadId, threadId), isNotNull(attempts.lostAt))).orderBy(attempts.dispatchedAt, attempts.id).all();
    const block = evaluateThreadSendBlock({
      activeRun: active && (active.status === "queued" || active.status === "running") ? { id: active.id, status: active.status } : null,
      attempts: candidates.map(({ attempt }) => rowToAttempt(attempt)),
    });
    if (block) return block;

    const run: Run = { id: randomUUID(), status: "queued", threadId, firstContext, createdAt: at };
    const receipt = { scope, commandId, threadId, runId: run.id, acceptedAt: at };
    db.insert(runs).values({ id: run.id, status: run.status, threadId, firstContextJson: firstContext, createdAt: at }).run();
    db.insert(commandReceipts).values({ scope, commandId, threadId, runId: run.id, payloadHash: payloadFingerprint, createdAt: at }).run();
    db.insert(outboxDispatches).values({ runId: run.id, prompt, status: "pending", createdAt: at, updatedAt: at }).run();
    appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
    db.update(threads).set({ updatedAt: at }).where(eq(threads.id, threadId)).run();
    return { kind: "accepted" as const, receipt };
  }) };
}
