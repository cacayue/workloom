import { toThreadInput } from "./input-row.ts";
import type { ThreadChange, ThreadChangeEntry } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import { onWriteCommit, type SqliteDb } from "../sqlite.ts";
import type { ThreadEventSource } from "../../shared/ports/thread-event-source.ts";
import { threadEvents, threadInputs, threads } from "./schema.ts";
import { threadSummary } from "./thread-read-store.ts";

export function createThreadEventSource(db: SqliteDb): ThreadEventSource {
  const client = db.$client;
  const deletion = client.prepare("SELECT 1 FROM conversation_deletions WHERE thread_id = ?");
  const thread = db.select().from(threads).where(eq(threads.id, sql.placeholder("id"))).prepare();
  const highWater = client.prepare("SELECT coalesce(max(rowid), 0) AS id FROM thread_events");
  const read = client.prepare(`SELECT e.rowid AS id, e.thread_id AS threadId, e.seq, e.created_at AS at,
    e.payload_json AS payload, EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id = e.thread_id) AS blocked
    FROM thread_events e WHERE e.rowid > ? ORDER BY e.rowid`);
  return {
    subscribe(listener) {
      let last = highWater.get()!.id as number;
      return onWriteCommit(client, () => {
        const entries: ThreadChangeEntry[] = [];
        for (const row of read.all(last)) {
          last = row.id as number;
          if (!row.blocked) entries.push({
            threadId: row.threadId as string, seq: row.seq as number, at: row.at as string,
            change: JSON.parse(row.payload as string) as ThreadChange,
          });
        }
        // Removing the newest thread can lower SQLite's reusable rowid high-water mark.
        if (!entries.length) last = highWater.get()!.id as number;
        listener(entries);
      });
    },
    summary(id) {
      if (deletion.get(id)) return undefined;
      const row = thread.get({ id });
      return row && threadSummary(db, row);
    },
    hydrate(threadId, seq, input) {
      if (deletion.get(threadId)) return undefined;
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
