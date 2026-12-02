import { createQueueStore } from "./queue-store.ts";
import type { ErrorInfo, Run, Attempt } from "@workloom/contracts";
import { and, or, desc, eq, sql, max, inArray, isNull } from "drizzle-orm";
import { fingerprintCommand } from "../../runtime/send-message.ts";
import { queueRun } from "./runtime-store.ts";
import type { HostExecutionStore, RestartCandidate } from "../../runtime/runtime-ports.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { rowToAttempt, attemptToRow } from "./attempt-row.ts";
import { recoverPendingCancellations } from "./cancellation-store.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { commandReceipts, attempts, runTimelineItems as items, threadInputs, runs, threadProviderBindings as bindings, threads } from "./schema.ts";

export function createRuntimeExecutionStore(db: SqliteDb): HostExecutionStore {
  const getRun = (id: string) => db.select().from(runs).where(eq(runs.id, id)).get();
  const touch = (id: string, at: string) => db.update(threads).set({ updatedAt: at }).where(eq(threads.id, id)).run();
  function updateRun(row: typeof runs.$inferSelect, status: Exclude<Run["status"], "queued">, at: string, error?: ErrorInfo) {
    const base = { inputId: row.inputId, id: row.id, threadId: row.threadId, createdAt: row.createdAt, firstContext: row.firstContextJson };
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
  const settleActiveRuns = (at: string) => withWriteTx(db.$client, () => {
    recoverPendingCancellations(db, at);
    db.update(threadInputs).set({ status: "cancelled", updatedAt: at })
      .where(and(eq(threadInputs.status, "queued"), or(
        inArray(threadInputs.id, db.select({ id: runs.inputId }).from(runs).where(inArray(runs.status, ["queued", "running"]))),
        and(eq(threadInputs.deliveryMode, "steer"), sql`${threadInputs.targetRunId} IS NOT NULL`)))).run();
    const affected = new Set<string>();
    const unresolved = db.select({ attempt: attempts, run: runs }).from(attempts)
      .innerJoin(runs, eq(attempts.runId, runs.id)).where(and(eq(attempts.dispatchKind, "possiblyDelivered"),
        isNull(attempts.nativeOutcome), isNull(attempts.lostAt))).orderBy(attempts.dispatchedAt, attempts.id).all();
    for (const { attempt, run } of unresolved) {
      const loss = { lossReason: "hostRestart", lostAt: at } as const;
      db.update(attempts).set(loss).where(eq(attempts.id, attempt.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt: rowToAttempt({ ...attempt, ...loss }) }, at);
      affected.add(run.threadId);
    }
    const candidates: RestartCandidate[] = [];
    for (const run of db.select().from(runs).where(inArray(runs.status, ["queued", "running"])).orderBy(runs.createdAt, runs.id).all()) {
      if (run.status === "running" && db.select().from(bindings).where(and(eq(bindings.threadId, run.threadId),
        eq(bindings.instanceId, run.firstContextJson.selection.instanceId))).get()?.providerThreadId) {
        candidates.push({ runId: run.id, threadId: run.threadId, firstContext: run.firstContextJson, createdAt: run.createdAt, finishedAt: at });
      }
      updateRun(run, "cancelled", at);
      affected.add(run.threadId);
    }
    for (const threadId of affected) touch(threadId, at);
    return candidates;
  });
  return {
    ...createQueueStore(db),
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
      const next = db.select({ inputId: threadInputs.id, runId: runs.id, threadId: runs.threadId, prompt: threadInputs.prompt, firstContext: runs.firstContextJson })
        .from(threadInputs).innerJoin(runs, eq(runs.inputId, threadInputs.id)).where(and(eq(runs.status, "queued"), eq(threadInputs.status, "queued")))
        .orderBy(runs.createdAt, runs.id).get();
      if (!next) return null;
      const claimed = db.update(threadInputs).set({ status: "dispatched", targetRunId: next.runId, updatedAt: at })
        .where(and(eq(threadInputs.id, next.inputId), eq(threadInputs.status, "queued"))).run();
      return claimed.changes ? next : null;
    }),
    failPreparation: ({ runId, at, error }) => withWriteTx(db.$client, () => {
      const run = getRun(runId);
      if (run?.status !== "queued" || db.select().from(attempts).where(and(eq(attempts.runId, runId),
        eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.nativeOutcome))).get()) return;
      updateRun(run, "failed", at, error);
      touch(run.threadId, at);
    }),
    recordIntent: ({ threadId, attempt, providerSessionId, correlationKey }) => withWriteTx(db.$client, () => {
      const run = getRun(attempt.runId);
      if (run?.status !== "queued" || run.threadId !== threadId) return false;
      const at = attempt.dispatchedAt;
      if (!db.select().from(threadInputs).where(and(eq(threadInputs.id, run.inputId), eq(threadInputs.status, "dispatched"))).get() ||
        db.select().from(attempts).where(eq(attempts.runId, run.id)).get()) return false;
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
        error = fact.kind === "possiblyDelivered" ? { code: fact.loss.reason, message: fact.loss.reason === "ackLost" ? "未收到 Provider 启动回执，连接已关闭" : "Provider 运行连接已中断" } : fact.error;
      }
      db.update(attempts).set(attemptToRow(attempt, row)).where(eq(attempts.id, row.id)).run();
      appendThreadEvent(db, run.threadId, { kind: "attemptUpdated", attempt }, at);
      if (run.status === "queued" || (run.status === "running" && status !== "running")) updateRun(run, status, at, error);
      touch(run.threadId, at);
    }),
    enqueueRestart: (source, prompt, cutoff, limit) => withWriteTx(db.$client, () => {
      const { runId, threadId, firstContext, finishedAt: at } = source;
      const command = { scope: "system", commandId: "restart-continuation:" + runId, threadId, prompt };
      if (db.select().from(commandReceipts).where(and(eq(commandReceipts.scope, command.scope),
        eq(commandReceipts.commandId, command.commandId))).get()) return "skipped";
      const thread = db.select().from(threads).where(eq(threads.id, threadId)).get();
      const latest = db.select().from(runs).where(eq(runs.threadId, threadId))
        .orderBy(desc(runs.createdAt), sql`rowid DESC`).get();
      const attempt = db.select().from(attempts).where(eq(attempts.runId, runId))
        .orderBy(desc(attempts.dispatchedAt), desc(attempts.id)).get();
      if (thread?.queueState !== "active" || db.select({ id: threadInputs.id }).from(threadInputs)
        .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.status, "queued"))).get()) return "skipped";
      if (thread.settledAt !== null || latest?.id !== runId || latest.status !== "cancelled" ||
        attempt?.cancelRequestedAt !== null || db.select().from(items).where(and(eq(items.runId, runId),
          eq(items.kind, "request"), isNull(items.finishedAt))).get() ||
        db.select().from(runs).where(and(eq(runs.threadId, threadId), inArray(runs.status, ["queued", "running"]))).get()) return "skipped";
      let ancestor = latest;
      for (let count = 1; ancestor.createdAt >= cutoff; count++) {
        const source = db.select().from(threadInputs).where(eq(threadInputs.id, ancestor.inputId)).get()?.continuationJson;
        if (!source) break;
        if (count >= limit) return "limited";
        ancestor = getRun(source.sourceRunId)!;
      }
      const { run } = queueRun(db, command, firstContext, fingerprintCommand([threadId, prompt], firstContext.selection), at, runId);
      appendThreadEvent(db, threadId, { kind: "runUpdated", run }, at);
      touch(threadId, at);
      return "queued";
    }),
    recoverPreviousProcess: settleActiveRuns,
    shutdownActiveRuns: settleActiveRuns,
  };
}
