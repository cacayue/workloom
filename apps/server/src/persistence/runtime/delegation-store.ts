import { DELEGATION_ACTIVE_STATUSES, type DelegationRecord, type AdmitDelegationInput, type AdmitDelegationResult } from "../../shared/ports/delegations.ts";
import { toDelegationSummary } from "../../shared/delegation-projection.ts";
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray, isNull, max } from "drizzle-orm";
import { deriveThreadTitle, type DelegationResultMeta, type Run } from "@workloom/contracts";
import { type WriteTxDb, type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import {
  attempts,
  delegationAuditEvents,
  delegations,
  runs,
  threadInputs,
  threads,
} from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { threadSummary } from "./thread-read-store.ts";
import { normalizeThreadBinding } from "./workspace-store.ts";

const DEFAULT_DELEGATION_MAX_ACTIVE_SLOTS = 3;

export type DelegationAdmissionErrorCode =
  | "parent_thread_not_found"
  | "parent_run_not_found"
  | "caller_not_authorized"
  | "slot_or_depth_limit"
  | "request_key_conflict";

export class DelegationAdmissionError extends Error {
  readonly code: DelegationAdmissionErrorCode;

  constructor(code: DelegationAdmissionErrorCode, message?: string) {
    super(message ?? code);
    this.name = "DelegationAdmissionError";
    this.code = code;
  }
}

export function toDelegationRecord(row: typeof delegations.$inferSelect): DelegationRecord {
  return {
    id: row.id,
    parentThreadId: row.parentThreadId,
    parentRunId: row.parentRunId,
    shortHandle: row.shortHandle,
    requestKey: row.requestKey,
    payloadHash: row.payloadHash,
    depth: row.depth,
    requestedTarget: JSON.parse(row.requestedTargetJson) as DelegationRecord["requestedTarget"],
    actualTarget: row.actualTargetJson === null ? null : (JSON.parse(row.actualTargetJson) as DelegationRecord["requestedTarget"]),
    childThreadId: row.childThreadId,
    boundRunId: row.boundRunId,
    boundAttemptId: row.boundAttemptId,
    status: row.status,
    beforeFingerprint: row.beforeFingerprint,
    afterFingerprint: row.afterFingerprint,
    readonlyVerification: row.readonlyVerification,
    resultRefJson: row.resultRefJson,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    cancelRequestedAt: row.cancelRequestedAt,
    cleanupState: row.cleanupState,
    notifiedInputId: row.notifiedInputId,
    readAt: row.readAt,
    consumedByRunId: row.consumedByRunId,
    consumedAt: row.consumedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    settledAt: row.settledAt,
  };
}

type Row = typeof delegations.$inferSelect;
function toRecord(row: typeof delegations.$inferSelect): DelegationRecord {
  return toDelegationRecord(row);
}

export function publishDelegationEvent(tx: WriteTxDb, row: Row, at: string) {
  const parentRuns = tx.select().from(runs).where(eq(runs.threadId, row.parentThreadId)).all().map(r => ({
    id: r.id,
    inputId: r.inputId,
    threadId: r.threadId,
    status: r.status,
    firstContext: r.firstContextJson,
    createdAt: r.createdAt,
  })) as unknown as Parameters<typeof toDelegationSummary>[1] extends infer S ? (S extends { runs: infer R } ? R : never) : never;
  const delegation = toDelegationSummary(toDelegationRecord(row), { runs: parentRuns }, at);
  appendThreadEvent(tx, row.parentThreadId, { kind: "delegationUpdated", delegation }, at);
}

const active = inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]);
const matches = (key: DelegationResultMeta) => and(eq(delegations.id, key.delegationId),
  eq(delegations.boundRunId, key.boundRunId), key.boundAttemptId === null
    ? isNull(delegations.boundAttemptId) : eq(delegations.boundAttemptId, key.boundAttemptId));

function binding(row: Row): DelegationResultMeta {
  return { delegationId: row.id, boundRunId: row.boundRunId!, boundAttemptId: row.boundAttemptId };
}

function audit(tx: WriteTxDb, key: DelegationResultMeta, eventKind: string, at: string, payload: object) {
  tx.insert(delegationAuditEvents).values({ id: randomUUID(), delegationId: key.delegationId,
    runId: key.boundRunId, attemptId: key.boundAttemptId, eventKind, createdAt: at, payloadJson: JSON.stringify(payload) }).run();
}

function notify(tx: WriteTxDb, row: Row, at: string) {
  const parent = tx.select().from(runs).where(eq(runs.id, row.parentRunId)).get()!.firstContextJson;
  const tail = tx.select({ position: max(threadInputs.position) }).from(threadInputs)
    .where(and(eq(threadInputs.threadId, row.parentThreadId), eq(threadInputs.status, "queued"))).get();
  const input = tx.select().from(threadInputs).where(eq(threadInputs.delegationId, row.id)).get();
  const id = input?.id ?? randomUUID();
  if (input && input.id === row.notifiedInputId && input.status !== "dispatched") {
    // Replace an obsolete, undispatched blocked notice without allocating another dedupe key.
    tx.update(threadInputs).set({ status: "queued", prompt: `[只读复核] ${row.shortHandle}: ${row.status}`,
      delegationMetaJson: binding(row), updatedAt: at }).where(eq(threadInputs.id, input.id)).run();
  } else if (!input) {
    tx.insert(threadInputs).values({
      id, threadId: row.parentThreadId, delegationId: row.id, delegationMetaJson: binding(row),
      sourceKind: "delegation_result", deliveryMode: "queue", status: "queued", position: (tail?.position ?? -1) + 1,
      prompt: `[只读复核] ${row.shortHandle}: ${row.status}`, attachmentsJson: [],
      selectionJson: parent.selection, expectedBindingJson: normalizeThreadBinding(parent),
      policyJson: { runtimeMode: parent.policy.runtimeMode, interactionMode: parent.policy.interactionMode },
      createdAt: at, updatedAt: at,
    }).run();
  }
  tx.update(delegations).set({ notifiedInputId: id }).where(eq(delegations.id, row.id)).run();
}

function withdraw(tx: WriteTxDb, row: Row, at: string) {
  if (!row.notifiedInputId) return;
  tx.update(threadInputs).set({ status: "cancelled", updatedAt: at })
    .where(and(eq(threadInputs.id, row.notifiedInputId), eq(threadInputs.status, "queued"))).run();
}

export function setDelegationBlocked(tx: WriteTxDb, runId: string, awaiting: boolean, at: string) {
  const row = tx.update(delegations).set({ status: awaiting ? "blocked" : "running", updatedAt: at })
    .where(and(eq(delegations.boundRunId, runId), eq(delegations.status, awaiting ? "running" : "blocked"))).returning().get();
  if (!row) return;
  if (!awaiting) withdraw(tx, row, at);
  audit(tx, binding(row), row.status, at, {});
  publishDelegationEvent(tx, row, at);
}

interface Settlement {
  status: "completed" | "failed" | "child_exited" | "interrupted";
  readonlyVerification: NonNullable<Row["readonlyVerification"]>;
  afterFingerprint: string | null;
  errorCode?: string;
  errorMessage?: string;
  turnId?: string;
}

export function settleDelegationCas(tx: WriteTxDb, key: DelegationResultMeta, result: Settlement, at: string) {
  const { turnId, ...fields } = result;
  const row = tx.update(delegations).set({ ...fields, settledAt: at, updatedAt: at,
    resultRefJson: turnId ? JSON.stringify({ ...key, turnId }) : null })
    .where(and(matches(key), active)).returning().get();
  if (!row) {
    if (tx.select().from(delegations).where(eq(delegations.id, key.delegationId)).get())
      audit(tx, key, "late_settlement", at, result);
    return false;
  }
  // A late terminal fact may beat a queued restart before its new Run is bound.
  tx.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(and(
    eq(threadInputs.threadId, row.childThreadId), eq(threadInputs.sourceKind, "continuation"), eq(threadInputs.status, "queued"))).run();
  notify(tx, row, at);
  const notified = tx.select().from(delegations).where(eq(delegations.id, row.id)).get() ?? row;
  publishDelegationEvent(tx, notified, at);
  return true;
}

export function markDelegationConsumed(tx: WriteTxDb, key: DelegationResultMeta, runId: string, at: string) {
  const consumer = tx.select().from(runs).where(and(eq(runs.id, runId), eq(runs.status, "succeeded"))).get();
  if (!consumer) return false;
  const updated = tx.update(delegations).set({ consumedAt: at, consumedByRunId: runId })
    .where(and(matches(key), eq(delegations.parentThreadId, consumer.threadId),
      eq(delegations.notifiedInputId, consumer.inputId), isNull(delegations.consumedAt))).returning().get();
  if (!updated) return false;
  publishDelegationEvent(tx, updated, at);
  return true;
}

export function createDelegationStore(db: SqliteDb) {
  function allocateShortHandle(tx: SqliteDb, parentThreadId: string): string {
    const existing = tx.select({ handle: delegations.shortHandle }).from(delegations)
      .where(eq(delegations.parentThreadId, parentThreadId)).all();
    const used = new Set(existing.map(row => row.handle));
    let n = existing.length + 1;
    while (used.has(`d${n}`)) n += 1;
    return `d${n}`;
  }

  return {
    isRoot(threadId: string) {
      return !!db.select({ id: threads.id }).from(threads).where(and(eq(threads.id, threadId),
        isNull(threads.parentThreadId), eq(threads.readOnly, false), isNull(threads.archivedAt))).get();
    },
    activeCaller(threadId: string, sessionId: string, instanceId: string) {
      return db.select({ runId: runs.id, context: runs.firstContextJson }).from(runs)
        .innerJoin(attempts, eq(attempts.runId, runs.id))
        .where(and(eq(runs.threadId, threadId), eq(runs.status, "running"),
          eq(attempts.providerSessionId, sessionId), eq(attempts.instanceId, instanceId),
          eq(attempts.dispatchKind, "possiblyDelivered"), isNull(attempts.lostAt),
          isNull(attempts.cancelRequestedAt), isNull(attempts.nativeOutcome))).get();
    },
    markBlocked: (runId: string, at: string) => withWriteTx(db, tx => setDelegationBlocked(tx, runId, true, at)),
    clearBlocked: (runId: string, at: string) => withWriteTx(db, tx => setDelegationBlocked(tx, runId, false, at)),
    settleDelegationCas: (key: DelegationResultMeta, result: Settlement, at: string) =>
      withWriteTx(db, tx => settleDelegationCas(tx, key, result, at)),

    cancelDelegationCas: (id: string, at: string) => withWriteTx(db, tx => {
      const row = tx.update(delegations).set({ status: "cancelled", cancelRequestedAt: at,
        cleanupState: "pending", settledAt: at, updatedAt: at }).where(and(eq(delegations.id, id), active)).returning().get();
      if (!row) {
        const current = tx.select().from(delegations).where(eq(delegations.id, id)).get();
        if (!current) return null;
        if (current.status !== "cancelled") audit(tx, binding(current), "late_cancel", at, {});
        return toRecord(current);
      }
      withdraw(tx, row, at);
      tx.update(threadInputs).set({ status: "cancelled", updatedAt: at })
        .where(and(eq(threadInputs.threadId, row.childThreadId), eq(threadInputs.status, "queued"))).run();
      publishDelegationEvent(tx, row, at);
      return toRecord(row);
    }),

    pendingCleanup: () => db.select({ row: delegations, context: runs.firstContextJson }).from(delegations)
      .innerJoin(runs, eq(runs.id, delegations.boundRunId)).where(eq(delegations.cleanupState, "pending")).all()
      .map(({ row, context }) => ({ delegation: toRecord(row), cwd: context.policy.cwd })),

    finishCleanup: (id: string, at: string) => withWriteTx(db, tx => {
      const row = tx.update(delegations).set({ cleanupState: "done", updatedAt: at })
        .where(and(eq(delegations.id, id), eq(delegations.cleanupState, "pending"))).returning().get();
      if (!row?.boundRunId) return;
      const run = tx.update(runs).set({ status: "cancelled", finishedAt: at, awaitingRequest: false })
        .where(and(eq(runs.id, row.boundRunId), inArray(runs.status, ["queued", "running"]))).returning().get();
      if (run) appendThreadEvent(tx, run.threadId, { kind: "runUpdated", run: {
        id: run.id, inputId: run.inputId, threadId: run.threadId, firstContext: run.firstContextJson,
        createdAt: run.createdAt, ...(run.startedAt && { startedAt: run.startedAt }), status: "cancelled", finishedAt: at,
      } }, at);
    }),

    recoverDelegations: (at: string) => withWriteTx(db, tx => {
      for (const row of tx.select().from(delegations).where(active).all()) {
        if (row.status === "awaiting_restart_continuation" && tx.select().from(threadInputs)
          .where(and(eq(threadInputs.threadId, row.childThreadId), eq(threadInputs.sourceKind, "continuation"),
            eq(threadInputs.status, "queued"))).get()) continue;
        settleDelegationCas(tx, binding(row), { status: "interrupted", errorCode: "hostRestart",
          readonlyVerification: "unverifiable", afterFingerprint: null }, at);
      }
      for (const row of tx.select().from(delegations).where(and(isNull(delegations.notifiedInputId),
        inArray(delegations.status, ["completed", "failed", "child_exited", "interrupted"]))).all()) notify(tx, row, at);
    }),

    fingerprintTarget(runId: string) {
      const row = db.select({ context: runs.firstContextJson, before: delegations.beforeFingerprint }).from(delegations)
        .innerJoin(runs, eq(runs.id, delegations.boundRunId)).where(and(eq(runs.id, runId), active)).get();
      return row && { cwd: row.context.policy.cwd, before: row.before };
    },

    readDelegationResult: (key: DelegationResultMeta, at: string) => withWriteTx(db, tx => {
      const row = tx.select().from(delegations).where(matches(key)).get();
      if (!row?.settledAt) return null;
      if (!row.readAt) {
        const updated = tx.update(delegations).set({ readAt: at }).where(matches(key)).returning().get();
        if (updated) {
          publishDelegationEvent(tx, updated, at);
          return toRecord(updated);
        }
        row.readAt = at;
      }
      return toRecord(row);
    }),

    markDelegationConsumed: (key: DelegationResultMeta, runId: string, at: string) =>
      withWriteTx(db, tx => markDelegationConsumed(tx, key, runId, at)),

    admit(input: AdmitDelegationInput): AdmitDelegationResult {
      if (input.firstContext.policy.runtimeMode !== "read-only") {
        throw new DelegationAdmissionError("caller_not_authorized", "M1.7 delegation requires read-only policy");
      }
      const maxSlots = input.maxActiveSlots ?? DEFAULT_DELEGATION_MAX_ACTIVE_SLOTS;
      if (!Number.isInteger(maxSlots) || maxSlots < 1) {
        throw new RangeError("maxActiveSlots must be a positive integer");
      }

      return withWriteTx(db, tx => {
        const parent = tx.select().from(threads).where(eq(threads.id, input.parentThreadId)).get();
        if (!parent) throw new DelegationAdmissionError("parent_thread_not_found");
        if (parent.archivedAt !== null) {
          throw new DelegationAdmissionError("caller_not_authorized", "Archived thread cannot delegate");
        }
        // M1.7 enforces max_depth = 1: child / read-only threads can never spawn sub-delegations.
        if (parent.parentThreadId !== null || parent.readOnly) {
          throw new DelegationAdmissionError("slot_or_depth_limit", "Delegation max_depth = 1 exceeded");
        }

        const parentRun = tx.select({ id: runs.id }).from(runs)
          .where(and(eq(runs.id, input.parentRunId), eq(runs.threadId, input.parentThreadId))).get();
        if (!parentRun) throw new DelegationAdmissionError("parent_run_not_found");

        const existing = tx.select().from(delegations)
          .where(and(eq(delegations.parentThreadId, input.parentThreadId), eq(delegations.requestKey, input.requestKey)))
          .get();
        if (existing) {
          if (existing.payloadHash !== input.payloadHash) {
            throw new DelegationAdmissionError("request_key_conflict", "Request key reused with different payload");
          }
          return { kind: "replayed", delegation: toRecord(existing) } as const;
        }

        const activeCount = tx.select({ value: count() }).from(delegations)
          .where(and(
            eq(delegations.parentThreadId, input.parentThreadId),
            inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
          )).get()?.value ?? 0;
        if (activeCount >= maxSlots) {
          throw new DelegationAdmissionError("slot_or_depth_limit", `Active delegation slot limit (${maxSlots}) reached`);
        }

        const shortHandle = allocateShortHandle(tx, input.parentThreadId);
        const delegationId = randomUUID();
        const childThreadId = randomUUID();
        const inputId = randomUUID();
        const boundRunId = randomUUID();
        const binding = normalizeThreadBinding(input.firstContext);
        const childThreadRow = {
          id: childThreadId,
          projectId: binding.projectId,
          worktreeId: binding.worktreeId,
          parentThreadId: input.parentThreadId,
          readOnly: true,
          title: input.title?.trim() || deriveThreadTitle(input.prompt),
          queueState: "active" as const,
          queuePauseReason: null,
          archivedAt: null,
          settledAt: null,
          createdAt: input.at,
          updatedAt: input.at,
        };
        tx.insert(threads).values(childThreadRow).run();

        tx.insert(threadInputs).values({
          id: inputId,
          threadId: childThreadId,
          sourceKind: "user",
          continuationJson: null,
          delegationId: null,
          delegationMetaJson: null,
          deliveryMode: "queue",
          status: "queued",
          position: 0,
          prompt: input.prompt,
          selectionJson: input.firstContext.selection,
          policyJson: {
            runtimeMode: input.firstContext.policy.runtimeMode,
            interactionMode: input.firstContext.policy.interactionMode,
          },
          referencesJson: undefined,
          attachmentsJson: [],
          expectedBindingJson: binding,
          createdAt: input.at,
          updatedAt: input.at,
        }).run();

        const run: Run = {
          id: boundRunId,
          inputId,
          threadId: childThreadId,
          status: "queued",
          firstContext: input.firstContext,
          createdAt: input.at,
        };
        tx.insert(runs).values({
          id: run.id,
          inputId: run.inputId,
          threadId: run.threadId,
          status: run.status,
          firstContextJson: input.firstContext,
          createdAt: run.createdAt,
        }).run();

        const inserted = tx.insert(delegations).values({
          id: delegationId,
          parentThreadId: input.parentThreadId,
          parentRunId: input.parentRunId,
          shortHandle,
          requestKey: input.requestKey,
          payloadHash: input.payloadHash,
          depth: 1,
          requestedTargetJson: JSON.stringify(input.requestedTarget),
          actualTargetJson: null,
          childThreadId,
          boundRunId,
          boundAttemptId: null,
          status: "queued",
          beforeFingerprint: input.beforeFingerprint ?? null,
          afterFingerprint: null,
          readonlyVerification: null,
          resultRefJson: null,
          errorCode: null,
          errorMessage: null,
          cancelRequestedAt: null,
          cleanupState: "none",
          notifiedInputId: null,
          readAt: null,
          consumedByRunId: null,
          consumedAt: null,
          createdAt: input.at,
          updatedAt: input.at,
          settledAt: null,
        }).returning().get()!;

        appendThreadEvent(tx, childThreadId, { kind: "threadUpdated", thread: threadSummary(tx, childThreadRow) }, input.at);
        appendThreadEvent(tx, childThreadId, { kind: "runUpdated", run }, input.at);
        publishDelegationEvent(tx, inserted, input.at);

        return { kind: "admitted", delegation: toRecord(inserted) } as const;
      });
    },

    getById(id: string): DelegationRecord | null {
      return withReadTx(db.$client, () => {
        const row = db.select().from(delegations).where(eq(delegations.id, id)).get();
        return row ? toRecord(row) : null;
      });
    },

    getByHandle(parentThreadId: string, shortHandle: string): DelegationRecord | null {
      return withReadTx(db.$client, () => {
        const row = db.select().from(delegations)
          .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.shortHandle, shortHandle)))
          .get();
        return row ? toRecord(row) : null;
      });
    },

    listByParent(parentThreadId: string): DelegationRecord[] {
      return withReadTx(db.$client, () =>
        db.select().from(delegations)
          .where(eq(delegations.parentThreadId, parentThreadId))
          .orderBy(desc(delegations.createdAt), desc(delegations.id))
          .all()
          .map(toRecord),
      );
    },

    countActiveByParent(parentThreadId: string): number {
      return withReadTx(db.$client, () =>
        db.select({ value: count() }).from(delegations)
          .where(and(
            eq(delegations.parentThreadId, parentThreadId),
            inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
          )).get()?.value ?? 0,
      );
    },

    hasActiveDelegations(parentThreadId: string): boolean {
      return this.countActiveByParent(parentThreadId) > 0;
    },

    recordRejection(
      parentThreadId: string,
      parentRunId: string,
      target: AdmitDelegationInput["requestedTarget"],
      errorCode: string,
      errorMessage: string | undefined,
      at: string,
    ) {
      withWriteTx(db, tx => {
        if (!tx.select({ id: threads.id }).from(threads).where(eq(threads.id, parentThreadId)).get()) return;
        appendThreadEvent(tx, parentThreadId, {
          kind: "systemMarkerRecorded",
          marker: {
            markerKind: "delegation_rejected",
            parentRunId,
            target,
            errorCode,
            ...(errorMessage ? { errorMessage } : {}),
          },
        }, at);
      });
    },
  };
}
