import { createConversationStore } from "./conversation-store.ts";
import { toThreadInput } from "./input-row.ts";
import type { ThreadChange, ThreadChangeEntry } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import { onWriteCommit, type SqliteDb } from "../sqlite.ts";
import type { ThreadEventSource } from "../../shared/ports/thread-event-source.ts";
import { threadEvents, threadInputs, threads } from "./schema.ts";
import { threadSummary } from "./thread-read-store.ts";

export function createThreadEventSource(db: SqliteDb): ThreadEventSource {
  const { blocked } = createConversationStore(db);
  return {
    subscribe(listener) {
      let last = db.select({ id: sql<number>`coalesce(max(rowid),0)` }).from(threadEvents).get()!.id;
      return onWriteCommit(db.$client, () => {
        const entries: ThreadChangeEntry[] = [];
        for (const row of db.select({ id: sql<number>`rowid`, threadId: threadEvents.threadId, seq: threadEvents.seq,
        at: threadEvents.createdAt, payload: threadEvents.payloadJson }).from(threadEvents).where(sql`rowid > ${last}`).orderBy(sql`rowid`).all()) {
          if (!blocked(row.threadId)) entries.push({ threadId: row.threadId, seq: row.seq, at: row.at, change: JSON.parse(row.payload) as ThreadChange });
          last = row.id;
        }
        // Removing the newest thread can lower SQLite's reusable rowid high-water mark.
        if (!entries.length) last = db.select({ id: sql<number>`coalesce(max(rowid),0)` }).from(threadEvents).get()!.id;
        listener(entries);
      });
    },
    summary(id) {
      if (blocked(id)) return undefined;
      const row = db.select().from(threads).where(eq(threads.id, id)).get();
      return row && threadSummary(db, row);
    },
    hydrate(threadId, seq, input) {
      if (blocked(threadId)) return undefined;
      const row = db.select().from(threadInputs).where(eq(threadInputs.id, input.id)).get();
      // Even equal timestamps do not distinguish two edits in one millisecond.
      const newer = db.select({ seq: threadEvents.seq }).from(threadEvents).where(sql`${threadEvents.threadId} = ${threadId}
        AND ${threadEvents.seq} > ${seq} AND ${threadEvents.eventType} = 'inputUpdated'
        AND json_extract(${threadEvents.payloadJson}, '$.input.id') = ${input.id}`).limit(1).get();
      if (!row || newer) return undefined;
      return { ...toThreadInput(row), ...input };
    },
  };
}
