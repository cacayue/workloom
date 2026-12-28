import type { DatabaseSync, StatementSync } from "node:sqlite";
import { toThreadInput } from "./input-row.ts";
import type { ThreadChange, ThreadChangeEntry } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import { onWriteCommit, type SqliteDb } from "../sqlite.ts";
import type { ThreadEventSource } from "../../shared/ports/thread-event-source.ts";
import { threadEvents, threadInputs, threads } from "./schema.ts";
import { threadIndexSummary, threadSummary } from "./thread-read-store.ts";

type RawEventRow = {
  id: number;
  threadId: string;
  seq: number;
  at: string;
  payload: string;
  blocked: number;
};

const eventSourceStmts = new WeakMap<DatabaseSync, {
  maxRowId: StatementSync;
  readEvents: StatementSync;
  isBlocked: StatementSync;
  hasNewerInput: StatementSync;
}>();

function getEventSourceStmts(client: DatabaseSync) {
  let cached = eventSourceStmts.get(client);
  if (cached) return cached;
  cached = {
    maxRowId: client.prepare("SELECT coalesce(max(rowid), 0) AS id FROM thread_events"),
    readEvents: client.prepare(
      `SELECT e.rowid AS id, e.thread_id AS threadId, e.seq AS seq, e.created_at AS at, e.payload_json AS payload, EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id = e.thread_id) AS blocked FROM thread_events e WHERE e.rowid > ? ORDER BY e.rowid`,
    ),
    isBlocked: client.prepare("SELECT 1 FROM conversation_deletions WHERE thread_id = ?"),
    hasNewerInput: client.prepare(
      `SELECT seq FROM thread_events WHERE thread_id = ? AND seq > ? AND event_type = 'inputUpdated' AND json_extract(payload_json, '$.input.id') = ? LIMIT 1`,
    ),
  };
  eventSourceStmts.set(client, cached);
  return cached;
}

export function createThreadEventSource(db: SqliteDb): ThreadEventSource {
  const stmts = getEventSourceStmts(db.$client);
  const isBlocked = (threadId: string) => stmts.isBlocked.get(threadId) !== undefined;
  return {
    subscribe(listener) {
      let last = (stmts.maxRowId.get() as { id: number }).id;
      return onWriteCommit(db.$client, () => {
        const rows = stmts.readEvents.all(last) as unknown as RawEventRow[];
        const entries: ThreadChangeEntry[] = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i]!;
          if (row.blocked === 0) {
            entries.push({ threadId: row.threadId, seq: row.seq, at: row.at, change: JSON.parse(row.payload) as ThreadChange });
          }
          last = row.id;
        }
        // Removing the newest thread can lower SQLite's reusable rowid high-water mark.
        if (!entries.length) last = (stmts.maxRowId.get() as { id: number }).id;
        listener(entries);
      });
    },
    summary(id) {
      if (isBlocked(id)) return undefined;
      const row = db.select().from(threads).where(eq(threads.id, id)).get();
      return row && threadSummary(db, row);
    },
    indexSummary(id) {
      return threadIndexSummary(db, id);
    },
    hydrate(threadId, seq, input) {
      if (isBlocked(threadId)) return undefined;
      const row = db.select().from(threadInputs).where(eq(threadInputs.id, input.id)).get();
      // Even equal timestamps do not distinguish two edits in one millisecond.
      const newer = stmts.hasNewerInput.get(threadId, seq, input.id);
      if (!row || newer) return undefined;
      return { ...toThreadInput(row), ...input };
    },
  };
}
