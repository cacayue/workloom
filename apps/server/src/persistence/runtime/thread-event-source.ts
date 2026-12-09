import type { ThreadChange, ThreadChangeEntry } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import { onWriteCommit, type SqliteDb } from "../sqlite.ts";
import type { ThreadEventSource } from "../../shared/ports/thread-event-source.ts";
import { threadEvents, threadInputs, threads } from "./schema.ts";
import { threadSummary } from "./thread-read-store.ts";

export function createThreadEventSource(db: SqliteDb): ThreadEventSource {
  return {
    subscribe(listener) {
      let last = db.select({ id: sql<number>`coalesce(max(rowid),0)` }).from(threadEvents).get()!.id;
      return onWriteCommit(db.$client, () => {
        const entries: ThreadChangeEntry[] = [];
        for (const row of db.select({ id: sql<number>`rowid`, threadId: threadEvents.threadId, seq: threadEvents.seq,
        at: threadEvents.createdAt, payload: threadEvents.payloadJson }).from(threadEvents).where(sql`rowid > ${last}`).orderBy(sql`rowid`).all()) {
          entries.push({ threadId: row.threadId, seq: row.seq, at: row.at, change: JSON.parse(row.payload) as ThreadChange });
          last = row.id;
        }
        listener(entries);
      });
    },
    summary(id) {
      const row = db.select().from(threads).where(eq(threads.id, id)).get();
      return row && threadSummary(db, row);
    },
    hydrate(threadId, seq, input) {
      const row = db.select().from(threadInputs).where(eq(threadInputs.id, input.id)).get();
      // Even equal timestamps do not distinguish two edits in one millisecond.
      const newer = db.select({ seq: threadEvents.seq }).from(threadEvents).where(sql`${threadEvents.threadId} = ${threadId}
        AND ${threadEvents.seq} > ${seq} AND ${threadEvents.eventType} = 'inputUpdated'
        AND json_extract(${threadEvents.payloadJson}, '$.input.id') = ${input.id}`).limit(1).get();
      if (!row || newer) return undefined;
      return {
        ...input, threadId, createdAt: row.createdAt, sourceKind: row.sourceKind, continuation: row.continuationJson,
        selection: row.selectionJson, policy: row.policyJson, prompt: row.prompt, attachments: row.attachmentsJson,
        lastPreflightError: row.lastPreflightErrorJson,
      };
    },
  };
}
