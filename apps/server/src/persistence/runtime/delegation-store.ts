import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { deriveThreadTitle, type FirstExecutionContext, type ModelSelection, type Run } from "@workloom/contracts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import {
  DELEGATION_ACTIVE_STATUSES,
  delegations,
  runs,
  threadInputs,
  threads,
  type DelegationCleanupState,
  type DelegationReadonlyVerification,
  type DelegationStatus,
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

interface DelegationTarget {
  readonly instanceId: string;
  readonly model: string;
  readonly options?: ModelSelection["options"];
}

export interface DelegationRecord {
  readonly id: string;
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly shortHandle: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly depth: number;
  readonly requestedTarget: DelegationTarget;
  readonly actualTarget: DelegationTarget | null;
  readonly childThreadId: string;
  readonly boundRunId: string | null;
  readonly boundAttemptId: string | null;
  readonly status: DelegationStatus;
  readonly beforeFingerprint: string | null;
  readonly afterFingerprint: string | null;
  readonly readonlyVerification: DelegationReadonlyVerification | null;
  readonly resultRefJson: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly cancelRequestedAt: string | null;
  readonly cleanupState: DelegationCleanupState;
  readonly notifiedInputId: string | null;
  readonly readAt: string | null;
  readonly consumedByRunId: string | null;
  readonly consumedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly settledAt: string | null;
}

export interface AdmitDelegationInput {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly requestKey: string;
  readonly payloadHash: string;
  readonly prompt: string;
  readonly title?: string;
  readonly requestedTarget: DelegationTarget;
  readonly firstContext: FirstExecutionContext;
  readonly beforeFingerprint?: string | null;
  readonly maxActiveSlots?: number;
  readonly at: string;
}

export interface AdmitDelegationResult {
  readonly kind: "admitted" | "replayed";
  readonly delegation: DelegationRecord;
}

function toRecord(row: typeof delegations.$inferSelect): DelegationRecord {
  return {
    id: row.id,
    parentThreadId: row.parentThreadId,
    parentRunId: row.parentRunId,
    shortHandle: row.shortHandle,
    requestKey: row.requestKey,
    payloadHash: row.payloadHash,
    depth: row.depth,
    requestedTarget: JSON.parse(row.requestedTargetJson) as DelegationTarget,
    actualTarget: row.actualTargetJson === null ? null : (JSON.parse(row.actualTargetJson) as DelegationTarget),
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
  };
}
