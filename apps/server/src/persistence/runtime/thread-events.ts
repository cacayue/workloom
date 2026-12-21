import type { HistoryRound } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { timelineItemKey, type RunTimelineEntry, type IsoDateTime, type ThreadChange, type ThreadId } from "@workloom/contracts";
import { and, desc, ne, eq, sql } from "drizzle-orm";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import { boardCursor } from "./board-cursor.ts";
import { boardAccessCursors, delegations, runs, threadClocks, threadEvents, continuityFacts } from "./schema.ts";

/** Append inside the caller's BEGIN IMMEDIATE transaction. Payloads are complete ThreadChange values. */
export function appendThreadEvent(db: WriteTxDb, threadId: ThreadId, change: ThreadChange, at: IsoDateTime, basis?: NonNullable<HistoryRound["continuity"]>["basis"]) {
  if (change.kind === "runUpdated" && change.run.status === "queued" && change.run.firstContext) {
    const previous = db.select().from(runs).where(and(eq(runs.threadId, threadId), ne(runs.id, change.run.id)))
      .orderBy(desc(runs.createdAt), sql`rowid DESC`).get();
    if (previous && (!isDeepStrictEqual(previous.firstContextJson.selection, change.run.firstContext.selection)
      || !isDeepStrictEqual(previous.firstContextJson.policy, change.run.firstContext.policy))) {
      appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "selection_changed",
        previousRunId: previous.id, runId: change.run.id } }, at);
    }
  }
  const seq = (db.select({ value: threadClocks.highWater })
    .from(threadClocks).where(eq(threadClocks.threadId, threadId)).get()?.value ?? 0) + 1;
  if (change.kind === "systemMarkerRecorded" &&
    ["context_handoff", "context_compaction", "responsibility_handoff",
      "late_delegation_notice", "stale_responsibility_blocked"].includes(change.marker.markerKind)) {
    const marker = { ...change.marker };
    if (marker.markerKind === "context_compaction") {
      delete marker.summary;
      delete marker.errorMessage;
    }
    db.insert(continuityFacts).values({ threadId, seq, version: 1, createdAt: at,
      basisJson: JSON.stringify({
        marker: marker.markerKind === "responsibility_handoff"
          ? { markerKind: marker.markerKind, deliverableRef: marker.deliverableRef, version: marker.version }
          : marker,
        basis,
      }) }).run();
  }
  db.insert(threadEvents).values({ threadId, seq, eventType: change.kind, createdAt: at,
    runId: change.kind === "timelineItemRecorded" ? change.runId : change.kind === "runUpdated" ? change.run.id : change.kind === "attemptUpdated" ? change.attempt.runId : null,
    attemptId: change.kind === "attemptUpdated" ? change.attempt.id : null, payloadJson: JSON.stringify(change),
  }).run();
}

/** Project timeline item anchors for snapshot/dedup read views only; never use thread_events as a state-machine guard. */
export function timelineProjection(db: SqliteDb, threadId: string, runId?: string) {
  const byRun: Record<string, Map<string, RunTimelineEntry>> = Object.create(null);
  for (const row of db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "timelineItemRecorded"), runId === undefined ? undefined : eq(threadEvents.runId, runId))).orderBy(threadEvents.seq).all()) {
    const { item } = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "timelineItemRecorded" }>;
    (byRun[row.runId!] ??= new Map()).set(timelineItemKey(item), item);
  }
  return byRun;
}

// Membership changes invalidate both sides, even when the new scope has no visible blocks.
export function invalidateBoard(tx: WriteTxDb, rootId: string, at: string) {
  const { cursor } = boardCursor(tx, rootId);
  if (!cursor) return;
  const children = tx.selectDistinct({ id: delegations.childThreadId }).from(delegations)
    .where(eq(delegations.parentThreadId, rootId)).all();
  // Before the first delegation there are no member projections to invalidate.
  if (children.length) {
    tx.insert(boardAccessCursors).values({ rootId, cursor: cursor + 1 })
      .onConflictDoUpdate({ target: boardAccessCursors.rootId, set: { cursor: cursor + 1 } }).run();
  }
  appendThreadEvent(tx, rootId, { kind: "boardChanged" }, at);
  for (const child of children) appendThreadEvent(tx, child.id, { kind: "boardChanged" }, at);
}
