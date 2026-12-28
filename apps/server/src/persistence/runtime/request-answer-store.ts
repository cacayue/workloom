import { ACTIVE_RUN_STATUSES, runtimeRequestDecisionRecordSchema, type RuntimeRequestDecisionRecord, type RuntimeRequestReview } from "@workloom/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { RequestAnswerStore } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { attempts, conversationDeletions, requestAnswers, runs, threads } from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";

const outstanding = sql`${requestAnswers.state} IN ('unconfirmed', 'auditPending')`;
const readable = sql`NOT EXISTS (SELECT 1 FROM ${conversationDeletions} WHERE ${conversationDeletions.threadId} = ${runs.threadId})`;

export function hasOutstandingAnswer(db: SqliteDb, runId: string) {
  return !!db.select({ id: requestAnswers.id }).from(requestAnswers).innerJoin(attempts, eq(requestAnswers.attemptId, attempts.id))
    .where(and(outstanding, eq(attempts.runId, runId))).get();
}

export function requestReviewProjection(db: SqliteDb, threadId: string, runIds?: string[]): RuntimeRequestReview[] {
  return db.select({
    runId: attempts.runId, attemptId: attempts.id, requestId: requestAnswers.requestId,
    kind: requestAnswers.kind, startedAt: requestAnswers.startedAt,
    state: sql<RuntimeRequestReview["state"]>`${requestAnswers.state}`,
  }).from(requestAnswers)
    .innerJoin(attempts, eq(requestAnswers.attemptId, attempts.id))
    .innerJoin(runs, eq(runs.id, attempts.runId))
    .where(and(outstanding, readable, eq(runs.threadId, threadId), runIds && inArray(runs.id, runIds)))
    .orderBy(requestAnswers.id).all();
}

function reserve(db: SqliteDb, intent: Parameters<RequestAnswerStore["reserve"]>[0]) {
  const { threadId, runId, attemptId, requestId, kind, parentRunId, startedAt } = intent;
  return withWriteTx(db, tx => {
    const owned = tx.select({ id: attempts.id }).from(attempts)
      .innerJoin(runs, eq(attempts.runId, runs.id)).innerJoin(threads, eq(runs.threadId, threads.id))
      .where(and(readable, eq(runs.threadId, threadId), eq(runs.id, runId), inArray(runs.status, [...ACTIVE_RUN_STATUSES]),
        isNull(threads.archivedAt), isNull(threads.settledAt), eq(attempts.id, attemptId),
        eq(attempts.providerSessionId, intent.providerSessionId), eq(attempts.providerThreadId, intent.providerThreadId),
        intent.providerTurnId === null ? undefined : eq(attempts.providerTurnId, intent.providerTurnId),
        eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.lostAt),
        isNull(attempts.nativeOutcome), isNull(attempts.cancelRequestedAt))).get();
    if (!owned) throw new RuntimeError("Runtime:RequestExpired");
    const row = tx.insert(requestAnswers).values({ attemptId, requestId, kind, parentRunId, startedAt, state: "unconfirmed" })
      .onConflictDoNothing().returning({ id: requestAnswers.id }).get();
    if (!row) throw new RuntimeError("Runtime:RequestExpired");
    return row.id;
  });
}

// The receipt describes the actor's decision returned by this live adapter call, not the outcome of the approved action.
function record(db: SqliteDb, id: number, decision: RuntimeRequestDecisionRecord) {
  withWriteTx(db, tx => {
    const owner = tx.select({ threadId: runs.threadId }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
      .where(and(readable, eq(runs.id, decision.runId), eq(attempts.id, decision.attemptId))).get();
    if (!owner) throw new RuntimeError("Runtime:RequestExpired");
    const row = tx.update(requestAnswers).set({ state: "recorded", pendingAudit: null })
      .where(and(eq(requestAnswers.id, id), outstanding, eq(requestAnswers.requestId, decision.requestId),
        eq(requestAnswers.attemptId, decision.attemptId), eq(requestAnswers.kind, decision.kind),
        decision.decidedBy === "user" ? isNull(requestAnswers.parentRunId) : sql`${requestAnswers.parentRunId} IS NOT NULL`))
      .returning({ id: requestAnswers.id }).get();
    if (!row) throw new RuntimeError("Runtime:RequestExpired");
    appendThreadEvent(tx, owner.threadId, { kind: "requestDecided", decision }, decision.decidedAt);
  });
}

function pending(id: number) {
  return and(eq(requestAnswers.id, id), eq(requestAnswers.state, "unconfirmed"));
}

export function createRequestAnswerStore(db: SqliteDb): RequestAnswerStore {
  return {
    reserve: intent => reserve(db, intent),
    claimed: (attemptId, requestId) => !!db.select({ id: requestAnswers.id }).from(requestAnswers)
      .where(and(eq(requestAnswers.attemptId, attemptId), eq(requestAnswers.requestId, requestId),
        sql`${requestAnswers.state} NOT IN ('notSent', 'rejected')`)).get(),
    reject: (id, state) => withWriteTx(db, tx => {
      if (!tx.update(requestAnswers).set({ state }).where(pending(id)).returning({ id: requestAnswers.id }).get())
        throw new RuntimeError("Runtime:RequestExpired");
    }),
    record: (id, value) => {
      const decision = runtimeRequestDecisionRecordSchema.parse(value);
      try {
        record(db, id, decision);
      } catch (error) {
        if (error instanceof RuntimeError) throw error;
        // Preserve only a completed call's receipt if the event transaction rolled back. Never store the response body.
        const { promptSummary: _summary, ...receipt } = decision;
        withWriteTx(db, tx => tx.update(requestAnswers).set({ state: "auditPending", pendingAudit: receipt })
          .where(pending(id)).run());
        record(db, id, decision);
      }
    },
  };
}

export function recoverRequestAudits(db: SqliteDb) {
  const rows = db.select({ id: requestAnswers.id, receipt: requestAnswers.pendingAudit })
    .from(requestAnswers).where(eq(requestAnswers.state, "auditPending")).all();
  for (const { id, receipt } of rows) {
    try {
      record(db, id, runtimeRequestDecisionRecordSchema.parse(receipt));
    } catch {
      // Keep this receipt pending; it must not prevent independent threads from reopening.
      console.warn("Request audit still pending", { id });
    }
  }
}
