import type { DatabaseSync, StatementSync } from "node:sqlite";
import type { HistoryRound } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { timelineItemKey, type AttemptPlanSnapshot, type ProposalResponseRecord, type RunTimelineEntry, type RuntimeRequestDecisionRecord, type IsoDateTime, type ThreadChange, type ThreadId } from "@workloom/contracts";
import { and, eq, inArray } from "drizzle-orm";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import { boardCursor } from "./board-cursor.ts";
import { boardAccessCursors, delegations, threadEvents } from "./schema.ts";

const threadEventStmts = new WeakMap<DatabaseSync, {
  getClock: StatementSync;
  getPreviousRun: StatementSync;
  insertContinuityFact: StatementSync;
  insertEvent: StatementSync;
  insertEventAutoSeq: StatementSync;
}>();

function getThreadEventStmts(client: DatabaseSync) {
  let cached = threadEventStmts.get(client);
  if (cached) return cached;
  cached = {
    getClock: client.prepare("SELECT high_water AS value FROM thread_clocks WHERE thread_id = ?"),
    getPreviousRun: client.prepare(
      "SELECT id, first_context_json AS firstContextJson FROM runs WHERE thread_id = ? AND id <> ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
    ),
    insertContinuityFact: client.prepare(
      "INSERT INTO continuity_facts(thread_id, seq, version, created_at, basis_json) VALUES(?, ?, ?, ?, ?)",
    ),
    insertEvent: client.prepare(
      "INSERT INTO thread_events(thread_id, seq, event_type, run_id, attempt_id, payload_json, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)",
    ),
    insertEventAutoSeq: client.prepare(
      "INSERT INTO thread_events(thread_id, seq, event_type, run_id, attempt_id, payload_json, created_at) VALUES(?, COALESCE((SELECT high_water FROM thread_clocks WHERE thread_id = ?), 0) + 1, ?, ?, ?, ?, ?)",
    ),
  };
  threadEventStmts.set(client, cached);
  return cached;
}

/** Append inside the caller's BEGIN IMMEDIATE transaction. Payloads are complete ThreadChange values. */
export function appendThreadEvent(db: WriteTxDb, threadId: ThreadId, change: ThreadChange, at: IsoDateTime, basis?: NonNullable<HistoryRound["continuity"]>["basis"]) {
  const stmts = getThreadEventStmts(db.$client);
  if (change.kind === "runUpdated" && change.run.status === "queued" && change.run.firstContext) {
    const previous = stmts.getPreviousRun.get(threadId, change.run.id) as { id: string; firstContextJson: string } | undefined;
    if (previous) {
      const previousContext = JSON.parse(previous.firstContextJson) as { selection: unknown; policy: unknown };
      if (!isDeepStrictEqual(previousContext.selection, change.run.firstContext.selection)
        || !isDeepStrictEqual(previousContext.policy, change.run.firstContext.policy)) {
        appendThreadEvent(db, threadId, { kind: "systemMarkerRecorded", marker: { markerKind: "selection_changed",
          previousRunId: previous.id, runId: change.run.id } }, at);
      }
    }
  }
  const runId = change.kind === "timelineItemRecorded" || change.kind === "planUpdated"
    ? change.runId
    : change.kind === "requestDecided"
      ? change.decision.runId
      : change.kind === "runUpdated"
        ? change.run.id
        : change.kind === "attemptUpdated"
          ? change.attempt.runId
          : null;
  const attemptId = change.kind === "attemptUpdated"
    ? change.attempt.id
    : change.kind === "planUpdated"
      ? change.attemptId
      : change.kind === "requestDecided"
        ? change.decision.attemptId
        : null;
  const payloadJson = JSON.stringify(change);
  if (change.kind === "systemMarkerRecorded" &&
    (change.marker.markerKind === "context_handoff" || change.marker.markerKind === "context_compaction")) {
    const seq = ((stmts.getClock.get(threadId) as { value: number } | undefined)?.value ?? 0) + 1;
    const marker = { ...change.marker };
    if (marker.markerKind === "context_compaction") {
      delete marker.summary;
      delete marker.errorMessage;
    }
    stmts.insertContinuityFact.run(threadId, seq, 1, at, JSON.stringify({ marker, basis }));
    stmts.insertEvent.run(threadId, seq, change.kind, runId, attemptId, payloadJson, at);
    return;
  }
  stmts.insertEventAutoSeq.run(threadId, threadId, change.kind, runId, attemptId, payloadJson, at);
}

function runFilter(id?: string | string[]) {
  if (id === undefined) return;
  return typeof id === "string" ? eq(threadEvents.runId, id) : inArray(threadEvents.runId, id);
}

/** Project timeline item anchors for snapshot/dedup read views only; never use thread_events as a state-machine guard. */
export function timelineProjection(db: SqliteDb, threadId: string, runId?: string | string[]) {
  const byRun: Record<string, Map<string, RunTimelineEntry>> = Object.create(null);
  for (const row of db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "timelineItemRecorded"), runFilter(runId))).orderBy(threadEvents.seq).all()) {
    const { item } = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "timelineItemRecorded" }>;
    (byRun[row.runId!] ??= new Map()).set(timelineItemKey(item), item);
  }
  return byRun;
}

/** Project the latest monotonic plan snapshot per attempt from durable thread_events. */
export function planProjection(db: SqliteDb, threadId: string, runId?: string | string[]): Record<string, AttemptPlanSnapshot> {
  const byAttempt: Record<string, AttemptPlanSnapshot> = Object.create(null);
  for (const row of db.select().from(threadEvents).where(and(eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "planUpdated"), runFilter(runId))).orderBy(threadEvents.seq).all()) {
    const change = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "planUpdated" }>;
    const existing = byAttempt[change.attemptId];
    if (existing && change.revision <= existing.revision) continue;
    byAttempt[change.attemptId] = {
      runId: change.runId,
      attemptId: change.attemptId,
      revision: change.revision,
      plan: change.plan,
      updatedAt: row.createdAt,
    };
  }
  return byAttempt;
}

/** Project immutable write-once request decision receipts per (attemptId, requestId) from durable thread_events. */
export function requestDecisionProjection(db: SqliteDb, threadId: string, runId?: string | string[]): RuntimeRequestDecisionRecord[] {
  const seen = new Map<string, RuntimeRequestDecisionRecord>();
  for (const row of db.select().from(threadEvents).where(and(
    eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "requestDecided"),
    runFilter(runId),
  )).orderBy(threadEvents.seq).all()) {
    const change = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "requestDecided" }>;
    const key = `${change.decision.attemptId}\0${change.decision.requestId}`;
    if (!seen.has(key)) seen.set(key, change.decision);
  }
  return [...seen.values()];
}

/** Project durable proposal responses (confirm / request revision) from thread_events. */
export function proposalResponseProjection(db: SqliteDb, threadId: string): ProposalResponseRecord[] {
  const seen = new Map<string, ProposalResponseRecord>();
  for (const row of db.select().from(threadEvents).where(and(
    eq(threadEvents.threadId, threadId),
    eq(threadEvents.eventType, "proposalResponded"),
  )).orderBy(threadEvents.seq).all()) {
    const change = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "proposalResponded" }>;
    const key = `${change.response.blockId}\0${change.response.requestKey}`;
    if (!seen.has(key)) seen.set(key, change.response);
  }
  return [...seen.values()];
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
