import { cancelNotificationBatch } from "./delegation-history.ts";
import { publishThreadState } from "./thread-read-store.ts";
import { pendingQueuedInput } from "./queue-store.ts";
import { buildRunAdoptionAndReceipt } from "./adoption-record.ts";
import { settleDelegationCas } from "./delegation-store.ts";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { CancellationStore, CancelTarget } from "../../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { type WriteTxDb, type SqliteDb, withWriteTx } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, delegations, runs, threadInputs, threads } from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";

function matches(target: CancelTarget) {
  return and(eq(attempts.id, target.attemptId), eq(attempts.runId, target.runId),
    eq(attempts.providerSessionId, target.providerSessionId), eq(attempts.providerThreadId, target.providerThreadId),
    eq(attempts.providerTurnId, target.providerTurnId));
}

function publish(db: WriteTxDb, threadId: string, row: typeof attempts.$inferSelect, at: string) {
  appendThreadEvent(db, threadId, { kind: "attemptUpdated", attempt: rowToAttempt(row) }, at);
  db.update(threads).set({ updatedAt: at }).where(eq(threads.id, threadId)).run();
}

export function recoverPendingCancellations(db: WriteTxDb, at: string) {
  const affected = db.update(attempts).set({ cancelDelivery: "unconfirmed" })
    .where(eq(attempts.cancelDelivery, "pending")).returning().all();
  for (const row of affected) {
    const { threadId } = db.select({ threadId: runs.threadId }).from(runs).where(eq(runs.id, row.runId)).get()!;
    publish(db, threadId, row, at);
  }
}

export function createCancellationStore(db: SqliteDb): CancellationStore {
  const runScope = (threadId: string, runId: string) => and(eq(runs.id, runId), eq(runs.threadId, threadId));
  return {
    cancelQueued: (threadId, runId, at) => withWriteTx(db, db => {
      const run = db.select().from(runs).where(and(runScope(threadId, runId), eq(runs.status, "queued"))).get();
      if (!run || db.select({ id: attempts.id }).from(attempts).where(eq(attempts.runId, runId)).get()) return false;
      db.update(runs).set({ status: "cancelled", finishedAt: at }).where(eq(runs.id, runId)).run();
      db.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(eq(threadInputs.id, run.inputId)).run();
      cancelNotificationBatch(db, run.inputId, at);
      const child = db.select().from(delegations).where(eq(delegations.boundRunId, runId)).get();
      if (child && !child.settledAt) {
        const built = buildRunAdoptionAndReceipt(db, run, "cancelled", undefined, { boundAttemptId: null });
        settleDelegationCas(db, { delegationId: child.id, boundRunId: runId, boundAttemptId: child.boundAttemptId }, {
          status: "interrupted",
          errorCode: "queuedInterrupted",
          errorMessage: "Queued Run interrupted before start.",
          actualTargetJson: null,
          ...(built.adoption && { adoption: built.adoption }),
        }, at);
      }
      const remaining = db.select({ id: threadInputs.id }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.status, "queued"))).get();
      db.update(threads).set({ updatedAt: at, ...(!remaining && { queueState: "active" as const, queuePauseReason: null }) })
        .where(eq(threads.id, threadId)).run();
      appendThreadEvent(db, threadId, { kind: "runUpdated", run: { id: runId, inputId: run.inputId, threadId,
        createdAt: run.createdAt, firstContext: run.firstContextJson, status: "cancelled", finishedAt: at } }, at);
      publishThreadState(db, threadId, at);
      return true;
    }),
    read: (threadId, runId) => {
      const row = db.select({ status: runs.status, attemptId: attempts.id, delivery: attempts.cancelDelivery,
        outcome: attempts.nativeOutcome }).from(runs).leftJoin(attempts, eq(attempts.runId, runs.id))
        .where(runScope(threadId, runId)).orderBy(desc(attempts.dispatchedAt), desc(attempts.id)).get();
      if (!row) throw new RuntimeError("Run:NotFound");
      return row;
    },
    request: (target, at) => withWriteTx(db, db => {
      if (!db.select({ id: runs.id }).from(runs).where(and(runScope(target.threadId, target.runId),
        eq(runs.status, "running"))).get()) return false;
      const row = db.update(attempts).set({ cancelRequestedAt: at, cancelDelivery: "pending" })
        .where(and(matches(target), eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.lostAt),
          isNull(attempts.nativeOutcome), isNull(attempts.cancelDelivery))).returning().get();
      if (!row) return false;
      const queued = db.select({ id: threadInputs.id }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, target.threadId), pendingQueuedInput(db))).get();
      if (queued) db.update(threads).set({ queueState: "paused", queuePauseReason: "user_stop", updatedAt: at })
        .where(eq(threads.id, target.threadId)).run();
      if (queued) publishThreadState(db, target.threadId, at);
      publish(db, target.threadId, row, at);
      return true;
    }),
    recordDelivery: (target, delivery, at) => withWriteTx(db, db => {
      if (!db.select({ id: runs.id }).from(runs).where(runScope(target.threadId, target.runId)).get()) return;
      const row = db.update(attempts).set({ cancelDelivery: delivery })
        .where(and(matches(target), eq(attempts.cancelDelivery, "pending"))).returning().get();
      if (row) publish(db, target.threadId, row, at);
    }),
  };
}
