import { and, eq, isNull } from "drizzle-orm";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import type { delegations } from "./schema.ts";
import { delegationHistory as history } from "./delegation-history-schema.ts";

type Member = typeof delegations.$inferSelect;
type Reason = NonNullable<typeof history.$inferSelect.reason>;

function identity(row: Member) {
  return { delegationId: row.id, boundRunId: row.boundRunId, boundAttemptId: row.boundAttemptId };
}

export function recordResultAction(tx: WriteTxDb, row: Member, kind: "read" | "consume", parentRunId: string, at: string) {
  tx.insert(history).values({ ...identity(row), kind, parentRunId, at }).run();
}

export function endNotification(tx: WriteTxDb, row: Member, reason: Reason, at: string) {
  if (!row.notifiedInputId) return;
  tx.update(history).set({ endedAt: at, reason }).where(and(
    eq(history.inputId, row.notifiedInputId), eq(history.delegationId, row.id), isNull(history.endedAt),
  )).run();
}

export function enqueueNotification(tx: WriteTxDb, row: Member, inputId: string, at: string) {
  // A terminal result can replace a pending question in the same batch.
  endNotification(tx, row, "invalidated", at);
  tx.insert(history).values({ ...identity(row), inputId, kind: row.status === "blocked" ? "question" : "result", at }).run();
}

export function claimNotifications(tx: WriteTxDb, inputId: string, parentRunId: string, at: string) {
  tx.update(history).set({ claimedAt: at, parentRunId }).where(and(
    eq(history.inputId, inputId), isNull(history.endedAt), isNull(history.claimedAt),
  )).run();
}

export function readDelegationHistory(db: SqliteDb, delegationId: string) {
  return db.select().from(history).where(eq(history.delegationId, delegationId)).orderBy(history.seq).all();
}

export function cancelNotificationBatch(tx: WriteTxDb, inputId: string, at: string) {
  tx.update(history).set({ endedAt: at, reason: "cancelled" }).where(and(
    eq(history.inputId, inputId), isNull(history.endedAt), isNull(history.claimedAt),
  )).run();
}
