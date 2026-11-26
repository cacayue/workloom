import type { Run, ThreadChange, ThreadSummary } from "@workloom/contracts";
import { and, desc, eq, gt, inArray, isNotNull, max, min, sql } from "drizzle-orm";
import type { ThreadReadStore } from "../../runtime/runtime-ports.ts";
import { evaluateThreadSendBlock } from "../../runtime/send-eligibility.ts";
import type { openRuntimeDatabase } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, runs, threadEvents, threadProviderBindings as bindings, threads } from "./schema.ts";

function toRun(row: typeof runs.$inferSelect): Run {
  const { id, threadId, createdAt, status, startedAt, finishedAt } = row;
  const base = { id, threadId, createdAt, firstContext: row.firstContextJson };
  const start = startedAt === null ? {} : { startedAt };
  switch (status) {
    case "queued": return { ...base, status };
    case "running": return { ...base, status, startedAt: startedAt! };
    case "succeeded": return { ...base, status, startedAt: startedAt!, finishedAt: finishedAt!, result: row.resultJson === null ? null : JSON.parse(row.resultJson) };
    case "cancelled": return { ...base, status, ...start, finishedAt: finishedAt! };
    case "failed": return { ...base, status, ...start, finishedAt: finishedAt!, error: {
      message: row.errorMessage!, ...(row.errorCode === null ? {} : { code: row.errorCode }),
    } };
  }
}

export function createThreadReadStore(db: ReturnType<typeof openRuntimeDatabase>): ThreadReadStore {
  function view<T>(read: () => T): T {
    db.$client.exec("BEGIN DEFERRED");
    try {
      const value = read();
      db.$client.exec("COMMIT");
      return value;
    } catch (error) {
      db.$client.exec("ROLLBACK");
      throw error;
    }
  }

  function readAttempts(threadId: string, lostOnly: boolean) {
    return db.select({ attempt: attempts }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
      .where(and(eq(runs.threadId, threadId), lostOnly ? isNotNull(attempts.lostAt) : undefined))
      .orderBy(attempts.dispatchedAt, attempts.id).all().map(({ attempt }) => rowToAttempt(attempt));
  }

  function summary(row: typeof threads.$inferSelect, evidence = readAttempts(row.id, true)): ThreadSummary {
    const active = db.select({ id: runs.id, status: runs.status }).from(runs)
      .where(and(eq(runs.threadId, row.id), inArray(runs.status, ["queued", "running"]))).get();
    const activeRun = active && (active.status === "queued" || active.status === "running")
      ? { id: active.id, status: active.status } : null;
    return { ...row, ...(row.projectId === null ? { projectId: null, worktreeId: null } : { projectId: row.projectId }),
      block: evaluateThreadSendBlock({ activeRun, attempts: evidence }) };
  }

  return {
    list: ({ status, limit, after }) => limit <= 0 ? [] : view(() => db.select().from(threads)
      .where(and(eq(threads.status, status), after && sql`(${threads.updatedAt}, ${threads.id}) < (${after.updatedAt}, ${after.threadId})`))
      .orderBy(desc(threads.updatedAt), desc(threads.id)).limit(limit).all().map(row => summary(row))),
    snapshot: threadId => view(() => {
      const row = db.select().from(threads).where(eq(threads.id, threadId)).get();
      if (!row) return null;
      const evidence = readAttempts(threadId, false);
      return {
        thread: summary(row, evidence), attempts: evidence,
        bindings: db.select({ instanceId: bindings.instanceId, providerThreadId: bindings.providerThreadId })
          .from(bindings).where(eq(bindings.threadId, threadId)).orderBy(bindings.instanceId).all(),
        runs: db.select().from(runs).where(eq(runs.threadId, threadId)).orderBy(runs.createdAt, runs.id).all().map(toRun),
        throughSeq: db.select({ seq: sql<number>`coalesce(max(${threadEvents.seq}), 0)`.mapWith(Number) }).from(threadEvents)
          .where(eq(threadEvents.threadId, threadId)).get()!.seq,
      };
    }),
    changes: ({ threadId, afterSeq, limit }) => view(() => {
      const scope = eq(threadEvents.threadId, threadId);
      const { lo, hi } = db.select({ lo: min(threadEvents.seq), hi: max(threadEvents.seq) }).from(threadEvents).where(scope).get()!;
      if (afterSeq < (lo === null ? 0 : lo - 1) || afterSeq > (hi ?? 0)) return { resyncRequired: true };
      const events = db.select().from(threadEvents).where(and(scope, gt(threadEvents.seq, afterSeq)))
        .orderBy(threadEvents.seq).limit(Math.max(0, limit)).all().map(row => ({
          threadId, seq: row.seq, at: row.createdAt, change: JSON.parse(row.payloadJson) as ThreadChange,
        }));
      return { resyncRequired: false, events, nextAfterSeq: events.at(-1)?.seq ?? afterSeq };
    }),
  };
}
