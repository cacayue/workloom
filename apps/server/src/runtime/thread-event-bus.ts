import type { ThreadChange, ThreadChangeEntry, ThreadStreamEvent, ThreadSummary } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import { onWriteCommit, type SqliteDb } from "../persistence/sqlite.ts";
import { threadEvents, threadInputs, threads } from "../persistence/runtime/schema.ts";
import { threadSummary } from "../persistence/runtime/thread-read-store.ts";

export class ThreadEventBus {
  readonly listeners = new Map<string, Set<(event: ThreadStreamEvent) => void>>();
  readonly index = new Set<(thread: ThreadSummary) => void>();
  readonly close: () => void;
  private readonly db: SqliteDb;
  constructor(db: SqliteDb) {
    this.db = db;
    let last = db.select({ id: sql<number>`coalesce(max(rowid),0)` }).from(threadEvents).get()!.id;
    this.close = onWriteCommit(db.$client, () => {
      const changed = new Set<string>();
      const byThread = new Map<string, ThreadChangeEntry[]>();
      for (const row of db.select({ id: sql<number>`rowid`, threadId: threadEvents.threadId, seq: threadEvents.seq,
        at: threadEvents.createdAt, payload: threadEvents.payloadJson }).from(threadEvents).where(sql`rowid > ${last}`).orderBy(sql`rowid`).all()) {
        const change = JSON.parse(row.payload) as ThreadChange;
        if (this.listeners.get(row.threadId)?.size) {
          const list = byThread.get(row.threadId) ?? [];
          list.push({ threadId: row.threadId, seq: row.seq, at: row.at, change });
          byThread.set(row.threadId, list);
        }
        if (change.kind === "threadUpdated" || change.kind === "runUpdated") changed.add(row.threadId);
        last = row.id;
      }
      for (const [threadId, entries] of byThread) {
        const sinks = this.listeners.get(threadId);
        if (!sinks?.size) continue;
        for (const frame of this.frames(entries)) {
          for (const send of sinks) send(frame);
        }
      }
      if (this.index.size) for (const id of changed) {
        const row = db.select().from(threads).where(eq(threads.id, id)).get();
        if (row) { const summary = threadSummary(db, row); for (const send of this.index) send(summary); }
      }
    });
  }

  frames(entries: readonly ThreadChangeEntry[]): ThreadStreamEvent[] {
    const latestInputSeq = new Map<string, number>();
    for (const entry of entries) {
      if (entry.change.kind === "inputUpdated") latestInputSeq.set(entry.change.input.id, entry.seq);
    }
    const result: ThreadStreamEvent[] = [];
    for (const entry of entries) {
      if (entry.change.kind === "inputUpdated" && latestInputSeq.get(entry.change.input.id) !== entry.seq) continue;
      const frame = this.frame(entry);
      if (frame.type === "sync.resync_required") return [frame];
      result.push(frame);
    }
    return result;
  }

  frame({ threadId, seq, at, change }: ThreadChangeEntry): ThreadStreamEvent {
    if (change.kind !== "inputUpdated") return { type: "sync.event", entry: { threadId, seq, at, change } };
    const row = this.db.select().from(threadInputs).where(eq(threadInputs.id, change.input.id)).get();
    // Even equal timestamps do not distinguish two edits in one millisecond.
    const newer = this.db.select({ seq: threadEvents.seq }).from(threadEvents).where(sql`${threadEvents.threadId} = ${threadId}
      AND ${threadEvents.seq} > ${seq} AND ${threadEvents.eventType} = 'inputUpdated'
      AND json_extract(${threadEvents.payloadJson}, '$.input.id') = ${change.input.id}`).limit(1).get();
    if (!row || newer) return { type: "sync.resync_required", reason: "input_hydration_unavailable" };
    return { type: "sync.event", entry: { threadId, seq, at, change: { kind: "inputUpdated", input: {
      ...change.input, threadId, createdAt: row.createdAt, sourceKind: row.sourceKind, continuation: row.continuationJson,
      selection: row.selectionJson, policy: row.policyJson, prompt: row.prompt, attachments: row.attachmentsJson,
      lastPreflightError: row.lastPreflightErrorJson,
    } } } };
  }
}
