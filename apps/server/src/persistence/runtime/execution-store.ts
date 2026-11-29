import type { ErrorInfo, Run, Attempt } from "@workloom/contracts";
import { and, eq, max, inArray, isNull } from "drizzle-orm";
import type { RuntimeExecutionStore } from "../../runtime/runtime-ports.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { rowToAttempt, attemptToRow } from "./attempt-row.ts";
import { recoverPendingCancellations } from "./cancellation-store.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { attempts, runTimelineItems as items, outboxDispatches as outbox, runs, threadProviderBindings as bindings, threads } from "./schema.ts";

export function createRuntimeExecutionStore(db: SqliteDb): RuntimeExecutionStore {
  const getRun = (id: string) => db.select().from(runs).where(eq(runs.id, id)).get();
  const touch = (id: string, at: string) => db.update(threads).set({ updatedAt: at }).where(eq(threads.id, id)).run();
  function updateRun(row: typeof runs.$inferSelect, status: Exclude<Run["status"], "queued">, at: string, error?: ErrorInfo) {
    const base = { id: row.id, threadId: row.threadId, createdAt: row.createdAt, firstContext: row.firstContextJson };
    const startedAt = row.startedAt ?? at;
    const timing = row.startedAt === null ? {} : { startedAt };
    const run: Run = status === "running" ? { ...base, status, startedAt }
      : status === "succeeded" ? { ...base, status, startedAt, finishedAt: at, result: null }
      : status === "failed" ? { ...base, status, ...timing, finishedAt: at, error: error ?? { message: "Provider turn failed" } }
      : { ...base, status, ...timing, finishedAt: at };
    db.update(runs).set({ status, startedAt: run.startedAt ?? null, finishedAt: status === "running" ? null : at,
      resultJson: status === "succeeded" ? "null" : null, errorCode: run.status === "failed" ? (error?.code ?? null) : null,
      errorMessage: run.status === "failed" ? run.error.message : null }).where(eq(runs.id, row.id)).run();
    appendThreadEvent(db, row.threadId, { kind: "runUpdated", run }, at);
  }
  return {
    recordTimelineItem: (runId, entry) => withWriteTx(db.$client, () => {
      const key = and(eq(items.runId, runId), eq(items.kind, entry.kind), eq(items.refId, entry.refId));
      const old = db.select().from(items).where(key).get();
      if (!old) {
        const seq = (db.select({ n: max(items.seq) }).from(items).where(eq(items.runId, runId)).get()?.n ?? 0) + 1;
        db.insert(items).values({ ...entry, runId, seq }).run();
        return { ...entry, seq };
      }
      if (!old.finishedAt && entry.finishedAt) db.update(items).set({ finishedAt: entry.finishedAt }).where(key).run();
      return { ...entry, seq: old.seq, startedAt: old.startedAt, ...(old.finishedAt && { finishedAt: old.finishedAt }) };
    }),
    claimNext: at => withWriteTx(db.$client, () => {
      const next = db.select({ runId: runs.id, threadId: runs.threadId, prompt: outbox.prompt, firstContext: runs.firstContextJson })
        .from(outbox).innerJoin(runs, eq(runs.id, outbox.runId)).where(eq(outbox.status, "pending"))
        .orderBy(outbox.createdAt, outbox.runId).get();
      if (!next) return null;
      const claimed = db.update(outbox).set({ status: "claimed", updatedAt: at })
        .where(and(eq(outbox.runId, next.runId), eq(outbox.status, "pending"))).run();
      return claimed.changes ? next : null;
    }),
    failPreparation: ({ runId, at, error }) => withWriteTx(db.$client, () => {
      const run = getRun(runId);
      if (run?.status !== "queued" || db.select().from(attempts).where(and(eq(attempts.runId, runId),
        eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.nativeOutcome))).get()) return;
      updateRun(run, "failed", at, error);
      db.update(outbox).set({ status: "cancelled", updatedAt: at }).where(eq(outbox.runId, runId)).run();
      touch(run.threadId, at);
    }),
    recordIntent: ({ threadId, attempt, providerSessionId, correlationKey }) => withWriteTx(db.$client, () => {
      const run = getRun(attempt.runId);
      if (run?.status !== "queued" || run.threadId !== threadId) return false;
      const at = attempt.dispatchedAt;
      if (!db.update(outbox).set({ status: "done", updatedAt: at }).where(and(eq(outbox.runId, run.id),
        eq(outbox.status, "claimed"))).run().changes) return false;
      const binding = { instanceId: attempt.instanceId, providerThreadId: attempt.providerThreadId };
      db.insert(bindings).values({ threadId, ...binding, updatedAt: at }).onConflictDoUpdate({
        target: [bindings.threadId, bindings.instanceId], set: { providerThreadId: binding.providerThreadId, updatedAt: at },
      }).run();
      db.insert(attempts).values(attemptToRow(attempt, { providerSessionId, correlationKey: correlationKey ?? null })).run();
      appendThreadEvent(db, threadId, { kind: "bindingUpdated", binding }, at);
      appendThreadEvent(db, threadId, { kind: "attemptUpdated", attempt }, at);
      touch(threadId, at);
      return true;
    }),
    recordFact: ({ runId, attemptId, fact, at }) => withWriteTx(db.$client, () => {
      const row = db.select().from(attempts).where(and(eq(attempts.id, attemptId), eq(attempts.runId, runId))).get();
      if (!row || row.dispatchKind !== "possiblyDelivered" || row.nativeOutcome !== null) return;
      const run = getRun(runId)!;
      const old = rowToAttempt(row);
      let attempt: Attempt;
      let status: "running" | "failed" | "cancelled" | "succeeded";
      let error: ErrorInfo | undefined;
      if (fact.kind === "identified" || fact.kind === "terminal") {
        if (row.providerTurnId !== null && (row.providerTurnId !== fact.turnId || (fact.kind === "identified" && (row.nativeStartedAt !== null || fact.startedAt === null)))) return;
        attempt = { ...old, native: { ...fact, startedAt: row.nativeStartedAt ?? fact.startedAt } };
        status = fact.kind === "identified" ? "running" : fact.outcome === "completed" ? "succeeded" : fact.outcome === "failed" ? "failed" : "cancelled";
        if (fact.kind === "terminal") error = fact.error;
      } else {
        if (row.lostAt !== null || (fact.kind !== "possiblyDelivered" && row.providerTurnId !== null)) return;
        attempt = { ...old, dispatch: fact };
        status = "failed";
        error = fact.kind === "possiblyDelivered" ? { code: fact.loss.reason, message: "Provider 回合结果待核对" } : fact.error;
      }
      db.update(attempts).set(attemptToRow(attempt, row)).where(eq(attempts.id, row.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt }, at);
      if (run.status === "queued" || (run.status === "running" && status !== "running")) updateRun(run, status, at, error);
      touch(run.threadId, at);
    }),
    recoverPreviousProcess: at => withWriteTx(db.$client, () => {
      recoverPendingCancellations(db, at);
      db.update(outbox).set({ status: "cancelled", updatedAt: at })
        .where(inArray(outbox.status, ["pending", "claimed"])).run();
      const affected = new Set<string>();
      const ended = new Set<string>();
      const unresolved = db.select({ attempt: attempts, run: runs }).from(attempts)
        .innerJoin(runs, eq(attempts.runId, runs.id)).where(and(eq(attempts.dispatchKind, "possiblyDelivered"),
          isNull(attempts.nativeOutcome), isNull(attempts.lostAt))).orderBy(attempts.dispatchedAt, attempts.id).all();
      for (const { attempt, run } of unresolved) {
        const loss = { lossReason: "hostRestart", lostAt: at } as const;
        db.update(attempts).set(loss).where(eq(attempts.id, attempt.id)).run();
        appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt: rowToAttempt({ ...attempt, ...loss }) }, at);
        if (!ended.has(run.id) && (run.status === "queued" || run.status === "running")) {
          updateRun(run, "failed", at, { code: "hostRestart", message: "Provider 回合结果待核对" });
          ended.add(run.id);
        }
        affected.add(run.threadId);
      }
      for (const run of db.select().from(runs).where(inArray(runs.status, ["queued", "running"])).orderBy(runs.createdAt, runs.id).all()) {
        const message = run.status === "queued" ? "Host 重启前未派发，已终止本次运行" : "Host 重启导致运行中断";
        updateRun(run, "failed", at, { code: "Runtime:HostRestarted", message });
        affected.add(run.threadId);
      }
      for (const threadId of affected) touch(threadId, at);
    }),
  };
}
