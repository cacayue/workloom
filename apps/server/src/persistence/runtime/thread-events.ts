import { isDeepStrictEqual } from "node:util";
import type { RunTimelineEntry, IsoDateTime, ThreadChange, ThreadId } from "@workloom/contracts";
import { and, desc, ne, eq, sql } from "drizzle-orm";
import type { SqliteDb } from "../sqlite.ts";
import { runs, threadEvents } from "./schema.ts";

/** Append inside the caller's BEGIN IMMEDIATE transaction. Payloads are complete ThreadChange values. */
export function appendThreadEvent(db: SqliteDb, threadId: ThreadId, change: ThreadChange, at: IsoDateTime) {
  if (change.kind === "runUpdated" && change.run.status === "queued" && change.run.firstContext) {
    const previous = db.select().from(runs).where(and(eq(runs.threadId, threadId), ne(runs.id, change.run.id)))
      .orderBy(desc(runs.createdAt), sql`rowid DESC`).get();
    if (previous && (!isDeepStrictEqual(previous.firstContextJson.selection, change.run.firstContext.selection)
      || !isDeepStrictEqual(previous.firstContextJson.policy, change.run.firstContext.policy))) {
      appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "selection_changed",
        previousRunId: previous.id, runId: change.run.id } }, at);
    }
  }
  const { seq } = db.select({ seq: sql<number>`coalesce(max(${threadEvents.seq}), 0) + 1` })
    .from(threadEvents).where(eq(threadEvents.threadId, threadId)).get()!;
  db.insert(threadEvents).values({ threadId, seq, eventType: change.kind, createdAt: at,
    runId: change.kind === "timelineItemRecorded" ? change.runId : change.kind === "runUpdated" ? change.run.id : change.kind === "attemptUpdated" ? change.attempt.runId : null,
    attemptId: change.kind === "attemptUpdated" ? change.attempt.id : null, payloadJson: JSON.stringify(change),
  }).run();
}

export function timelineProjection(db: SqliteDb, threadId: string, runId?: string) {
  const byRun: Record<string, Map<string, RunTimelineEntry>> = Object.create(null);
  for (const row of db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "timelineItemRecorded"), runId === undefined ? undefined : eq(threadEvents.runId, runId))).orderBy(threadEvents.seq).all()) {
    const { item } = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "timelineItemRecorded" }>;
    (byRun[row.runId!] ??= new Map()).set(item.kind + ":" + item.refId, item);
  }
  return byRun;
}
export function hasPendingRequest(db: SqliteDb, threadId: string) {
  return Object.values(timelineProjection(db, threadId)).some(items => [...items.values()].some(item => item.kind === "request" && !item.finishedAt));
}
