import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { InterruptDelegationResult, ResumeResult } from "@workloom/contracts";
import type { ResumeRejection } from "../../shared/ports/runtime-stores.ts";
import type { RecoveryAdmission } from "../../shared/recovery-command.ts";
import type { WriteTxDb } from "../sqlite.ts";
import { recoveryCommandReceipts as receipts } from "./schema.ts";

function key(scope: string, commandId: string) {
  return and(eq(receipts.scope, scope), eq(receipts.commandId, commandId));
}

/** Business mutation and terminal receipt share a transaction for resume. Interrupt commits its claim before calling the executor. */
export function claimRecovery<T>(
  tx: WriteTxDb, scope: string, commandId: string, threadId: string, payload: string, allowNew: boolean,
  legacy: () => RecoveryAdmission<T> | undefined,
): RecoveryAdmission<T> {
  const row = tx.select().from(receipts).where(key(scope, commandId)).get();
  if (row) {
    if (row.threadId !== threadId || row.payload !== payload) return { kind: "conflict" };
    if (row.result === null) return { kind: "pending" };
    return { kind: "settled", result: row.result as T };
  }
  const prior = legacy();
  if (prior) return prior;
  if (!allowNew) return { kind: "unavailable" };
  tx.insert(receipts).values({ scope, commandId, threadId, payload }).run();
  return { kind: "execute" };
}

export function settleRecovery(tx: WriteTxDb, scope: string, commandId: string, result: ResumeResult | ResumeRejection | InterruptDelegationResult) {
  const settled = tx.update(receipts).set({ result })
    .where(and(key(scope, commandId), isNotNull(receipts.payload), isNull(receipts.result))).run();
  if (settled.changes !== 1) throw new Error("Recovery command has no pending receipt");
}

export function releaseRecovery(tx: WriteTxDb, scope: string, commandId: string) {
  tx.delete(receipts).where(and(key(scope, commandId), isNotNull(receipts.payload), isNull(receipts.result))).run();
}
