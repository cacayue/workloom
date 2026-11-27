import type { IsoDateTime, ThreadChange, ThreadId } from "@workloom/contracts";
import { eq, sql } from "drizzle-orm";
import type { SqliteDb } from "../sqlite.ts";
import { threadEvents } from "./schema.ts";

/** Append inside the caller's BEGIN IMMEDIATE transaction. Payloads are complete ThreadChange values. */
export function appendThreadEvent(db: SqliteDb, threadId: ThreadId, change: ThreadChange, at: IsoDateTime) {
  const { seq } = db.select({ seq: sql<number>`coalesce(max(${threadEvents.seq}), 0) + 1` })
    .from(threadEvents).where(eq(threadEvents.threadId, threadId)).get()!;
  db.insert(threadEvents).values({ threadId, seq, eventType: change.kind, createdAt: at,
    runId: change.kind === "runUpdated" ? change.run.id : change.kind === "attemptUpdated" ? change.attempt.runId : null,
    attemptId: change.kind === "attemptUpdated" ? change.attempt.id : null, payloadJson: JSON.stringify(change),
  }).run();
}
