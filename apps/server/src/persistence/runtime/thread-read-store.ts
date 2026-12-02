import { appendThreadEvent, timelineProjection } from "./thread-events.ts";
import type { Run, ThreadChange, ThreadSummary } from "@workloom/contracts";
import { and, desc, eq, gt, inArray, isNotNull, isNull, max, min, sql } from "drizzle-orm";
import type { ThreadReadStore } from "../../runtime/runtime-ports.ts";
import { evaluateThreadSendBlock } from "../../runtime/send-eligibility.ts";
import { type SqliteDb, withReadTx } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, runs, threadInputs, threadEvents, threadProviderBindings as bindings, threads } from "./schema.ts";

function requireRunField(value: string | null, runId: string, status: Run["status"], field: string): string {
  if (value === null) throw new Error(`Corrupt run row ${runId} (${status}): missing ${field}`);
  return value;
}

function toRun(row: typeof runs.$inferSelect): Run {
  const { id, threadId, createdAt, status, startedAt, finishedAt } = row;
  const base = { inputId: row.inputId, id, threadId, createdAt, firstContext: row.firstContextJson };
  const start = startedAt === null ? {} : { startedAt };
  switch (status) {
    case "queued": return { ...base, status };
    case "running": return { ...base, status, startedAt: requireRunField(startedAt, id, status, "started_at") };
    case "succeeded": return {
      ...base, status,
      startedAt: requireRunField(startedAt, id, status, "started_at"),
      finishedAt: requireRunField(finishedAt, id, status, "finished_at"),
      result: row.resultJson === null ? null : JSON.parse(row.resultJson),
    };
    case "cancelled": return { ...base, status, ...start, finishedAt: requireRunField(finishedAt, id, status, "finished_at") };
    case "failed": return {
      ...base, status, ...start,
      finishedAt: requireRunField(finishedAt, id, status, "finished_at"),
      error: {
        message: requireRunField(row.errorMessage, id, status, "error_message"),
        ...(row.errorCode === null ? {} : { code: row.errorCode }),
      },
    };
  }
}

function readAttempts(db: SqliteDb, threadId: string) {
  return db.select({ attempt: attempts }).from(runs).innerJoin(attempts, eq(attempts.runId, runs.id))
    .where(and(eq(runs.threadId, threadId)))
    .orderBy(attempts.dispatchedAt, attempts.id).all().map(({ attempt }) => rowToAttempt(attempt));
}

export function readThreadSendBlock(db: SqliteDb, threadId: string) {
  const active = db.select({ id: runs.id, status: runs.status }).from(runs)
    .where(and(eq(runs.threadId, threadId), inArray(runs.status, ["queued", "running"]))).get();
  const activeRun = active && (active.status === "queued" || active.status === "running")
    ? { id: active.id, status: active.status } : null;
  return evaluateThreadSendBlock(activeRun);
}

export function threadSummary(db: SqliteDb, row: typeof threads.$inferSelect): ThreadSummary {
  const instanceId = sql<string>`json_extract(${runs.firstContextJson}, '$.selection.instanceId')`;
  const latestProvider = db.select({ instanceId }).from(runs)
    .where(and(eq(runs.threadId, row.id), isNotNull(instanceId)))
    .orderBy(desc(runs.createdAt), desc(runs.id)).get()?.instanceId
    ?? db.select({ instanceId: bindings.instanceId }).from(bindings).where(eq(bindings.threadId, row.id))
      .orderBy(desc(bindings.updatedAt), desc(bindings.instanceId)).get()?.instanceId
    ?? null;
  return { ...row, ...(row.projectId === null ? { projectId: null, worktreeId: null } : { projectId: row.projectId }),
    latestProvider, block: readThreadSendBlock(db, row.id) };
}

export function publishThreadState(db: SqliteDb, threadId: string, at: string) {
  const row = db.select().from(threads).where(eq(threads.id, threadId)).get()!;
  appendThreadEvent(db, threadId, { kind: "threadUpdated", thread: threadSummary(db, row) }, at);
}

export function createThreadReadStore(db: SqliteDb): ThreadReadStore {
  return {
    list: ({ settled, limit, after }) => limit <= 0 ? [] : withReadTx(db.$client, () => db.select().from(threads)
      .where(and(settled === undefined ? undefined : settled ? isNotNull(threads.settledAt) : isNull(threads.settledAt),
        after && sql`(${threads.updatedAt}, ${threads.id}) < (${after.updatedAt}, ${after.threadId})`))
      .orderBy(desc(threads.updatedAt), desc(threads.id)).limit(limit).all().map(row => threadSummary(db, row))),
    snapshot: threadId => withReadTx(db.$client, () => {
      const row = db.select().from(threads).where(eq(threads.id, threadId)).get();
      if (!row) return null;
      const evidence = readAttempts(db, threadId);
      const timelineByRun = Object.fromEntries(Object.entries(timelineProjection(db, threadId)).map(([id, items]) => [id, [...items.values()]]));
      return {
        inputs: db.select({ threadId: threadInputs.threadId, sourceKind: threadInputs.sourceKind, continuation: threadInputs.continuationJson,
          createdAt: threadInputs.createdAt, prompt: threadInputs.prompt, attachments: threadInputs.attachmentsJson,
          selection: threadInputs.selectionJson, policy: threadInputs.policyJson, lastPreflightError: threadInputs.lastPreflightErrorJson, id: threadInputs.id, status: threadInputs.status, position: threadInputs.position, deliveryMode: threadInputs.deliveryMode,
          updatedAt: threadInputs.updatedAt, targetRunId: threadInputs.targetRunId }).from(threadInputs).where(eq(threadInputs.threadId, threadId)).orderBy(threadInputs.position, threadInputs.createdAt, threadInputs.id).all(),
        systemMarkers: db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId), eq(threadEvents.eventType, "systemMarkerRecorded")))
          .orderBy(threadEvents.seq).all().map(row => ({ seq: row.seq, marker: (JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "systemMarkerRecorded" }>).marker })),
        ...(Object.keys(timelineByRun).length && { timelineByRun }),
        thread: threadSummary(db, row), attempts: evidence,
        bindings: db.select({ instanceId: bindings.instanceId, providerThreadId: bindings.providerThreadId })
          .from(bindings).where(eq(bindings.threadId, threadId)).orderBy(bindings.instanceId).all(),
        continuationsByInput: Object.fromEntries(db.select().from(threadInputs).where(and(eq(threadInputs.threadId, threadId),
          eq(threadInputs.sourceKind, "continuation"))).all().map(input => [input.id, input.continuationJson!])),
        runs: db.select().from(runs).where(eq(runs.threadId, threadId)).orderBy(runs.createdAt, runs.id).all().map(toRun),
        throughSeq: db.select({ seq: sql<number>`coalesce(max(${threadEvents.seq}), 0)`.mapWith(Number) }).from(threadEvents)
          .where(eq(threadEvents.threadId, threadId)).get()?.seq ?? 0,
      };
    }),
    changes: ({ threadId, afterSeq, limit }) => withReadTx(db.$client, () => {
      const scope = eq(threadEvents.threadId, threadId);
      const { lo, hi } = db.select({ lo: min(threadEvents.seq), hi: max(threadEvents.seq) }).from(threadEvents).where(scope).get() ?? { lo: null, hi: null };
      if (afterSeq < (lo === null ? 0 : lo - 1) || afterSeq > (hi ?? 0)) return { resyncRequired: true };
      const events = db.select().from(threadEvents).where(and(scope, gt(threadEvents.seq, afterSeq)))
        .orderBy(threadEvents.seq).limit(Math.max(0, limit)).all().map(row => ({
          threadId, seq: row.seq, at: row.createdAt, change: JSON.parse(row.payloadJson) as ThreadChange,
        }));
      // Older persisted summaries lack fields required by the current wire contract.
      if (events.some(({ change }) => change.kind === "threadUpdated" &&
        (change.thread.latestProvider === undefined || change.thread.settledAt === undefined))) {
        return { resyncRequired: true };
      }
      return { resyncRequired: false, events, nextAfterSeq: events.at(-1)?.seq ?? afterSeq };
    }),
  };
}
