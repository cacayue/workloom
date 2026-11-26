import type { Attempt, IsoDateTime } from "@workloom/contracts";
import { and, eq } from "drizzle-orm";
import type { ReconciliationStore } from "../../runtime/runtime-ports.ts";
import { assessAttempt } from "../../runtime/send-eligibility.ts";
import { type openRuntimeDatabase, withTransaction } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { appendThreadEvent } from "./runtime-store.ts";
import { attempts, runs, threads } from "./schema.ts";

export function createReconciliationStore(db: ReturnType<typeof openRuntimeDatabase>): ReconciliationStore {
  const find = (threadId: string, attemptId: string) => db.select({ attempt: attempts }).from(attempts)
    .innerJoin(runs, eq(runs.id, attempts.runId)).where(and(eq(attempts.id, attemptId), eq(runs.threadId, threadId))).get()?.attempt;
  const publish = (threadId: string, attempt: Attempt, at: IsoDateTime) => {
    appendThreadEvent(db, threadId, { kind: "attemptUpdated", attempt }, at);
    db.update(threads).set({ updatedAt: at }).where(eq(threads.id, threadId)).run();
  };
  return {
    recordObservation: ({ threadId, attemptId, binding, native, attribution }) => withTransaction(db.$client, () => {
      const row = find(threadId, attemptId);
      if (!row || row.instanceId !== binding.instanceId || row.providerThreadId !== binding.providerThreadId ||
          row.dispatchKind !== "possiblyDelivered" || row.lostAt === null || row.nativeOutcome !== null) return false;
      if (row.providerTurnId !== null && row.providerTurnId !== native.turnId) return false;
      if (attribution.kind === "storedTurnId" ? row.providerTurnId === null :
          attribution.kind !== "verifiedCorrelation" || !attribution.key || row.correlationKey !== attribution.key) return false;
      const error = native.outcome === "failed" ? native.error : undefined;
      const fields = { providerTurnId: native.turnId, nativeStartedAt: row.nativeStartedAt ?? native.startedAt,
        nativeOutcome: native.outcome, nativeTerminalObservedAt: native.observedAt, nativeEndedAt: native.endedAt,
        nativeErrorCode: error?.code ?? null, nativeErrorMessage: error?.message ?? null };
      db.update(attempts).set(fields).where(eq(attempts.id, attemptId)).run();
      publish(threadId, rowToAttempt({ ...row, ...fields }), native.observedAt);
      return true;
    }),
    confirmRelease: ({ threadId, attemptId, confirmed, at, actorId }) => withTransaction(db.$client, () => {
      if (confirmed !== true) throw new Error("Explicit confirmation required");
      const row = find(threadId, attemptId);
      if (!row) return { kind: "notFound" } as const;
      const attempt = rowToAttempt(row);
      if (assessAttempt(attempt).kind !== "needsReconciliation") return { kind: "notPending" } as const;
      const release = { at, actorId };
      db.update(attempts).set({ releasedAt: at, releasedBy: actorId }).where(eq(attempts.id, attemptId)).run();
      publish(threadId, { ...attempt, release }, at);
      return { kind: "released", release } as const;
    }),
  };
}
