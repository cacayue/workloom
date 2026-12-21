import { and, eq, isNull } from "drizzle-orm";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import { delegations, delegationHistory as history } from "./schema.ts";

type Member = typeof delegations.$inferSelect;
type Reason = NonNullable<typeof history.$inferSelect.reason>;

function identity(row: Member) {
  return { delegationId: row.id, boundRunId: row.boundRunId, boundAttemptId: row.boundAttemptId };
}

export function recordResultAction(tx: WriteTxDb, row: Member, kind: "read" | "consume", parentRunId: string, at: string,
  parentAttemptId?: string, readKey?: string) {
  tx.insert(history).values({ ...identity(row), kind, parentRunId, at, parentAttemptId, readKey })
    .onConflictDoNothing({ target: [history.delegationId, history.readKey] }).run();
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
  const owner = db.select({ version: delegations.historyVersion }).from(delegations)
    .where(eq(delegations.id, delegationId)).get();
  if (!owner) return null;
  const entries = db.select().from(history).where(eq(history.delegationId, delegationId)).orderBy(history.seq).all();
  return { coverage: owner.version === 1 ? "from_creation" : "unknown_before_upgrade", entries } as const;
}

export function cancelNotificationBatch(tx: WriteTxDb, inputId: string, at: string) {
  tx.update(history).set({ endedAt: at, reason: "cancelled" }).where(and(
    eq(history.inputId, inputId), isNull(history.endedAt), isNull(history.claimedAt),
  )).run();
}
