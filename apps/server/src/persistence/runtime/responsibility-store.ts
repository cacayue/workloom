import { endNotification } from "./delegation-history.ts";
import { createHash, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  POLICY_NOT_ALLOWED_REASONS,
  type DeliverableResponsibility,
  type DelegationResultMeta,
  type HandoffReadQuery,
  type HandoffReadResponse,
  type HandoffTransferBody,
  type HandoffTransferResult,
  type LateDelegationEvidence,
  type ResponsibilityHandoffReceipt,
  type ResponsibilityTransferAction,
  type RuntimeMode,
} from "@workloom/contracts";
import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import type {
  RelevantChildWriter,
  ResponsibilityReadScope,
  ResponsibilityStore,
  ResponsibilityTransferAuth,
  ResponsibilityTransferPreflight,
} from "../../shared/ports/responsibility.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { withReadTx, withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import {
  delegationAuditEvents,
  delegations,
  deliverableAssociations,
  deliverableResponsibilities,
  projects,
  responsibilityHandoffs,
  runs,
  threadInputs,
  threads,
  worktreeSlots,
} from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { readActiveRun, toRun } from "./thread-read-store.ts";
import { listAuthorizedReferenceIds } from "./thread-reference.ts";

function hashTransferPayload(
  input: HandoffTransferBody,
  action: ResponsibilityTransferAction,
  toThreadId: string,
  operator: string,
): string {
  return createHash("sha256").update(JSON.stringify({
    deliverableRef: input.deliverableRef,
    action,
    fromThreadId: input.fromThreadId ?? null,
    toThreadId,
    expectedVersion: input.expectedVersion,
    authorizationInputId: input.authorizationInputId ?? null,
    authorizationBasis: input.authorizationBasis,
    operator,
    title: input.title ?? null,
    scopeBoundary: input.scopeBoundary ?? null,
    candidateBaseline: input.candidateBaseline ?? null,
    evidenceRefs: input.evidenceRefs ?? [],
    associatedDelegationIds: input.associatedDelegationIds ?? [],
    associatedInputIds: input.associatedInputIds ?? [],
  })).digest("hex");
}

function projectResponsibility(
  db: SqliteDb,
  row: typeof deliverableResponsibilities.$inferSelect,
): DeliverableResponsibility {
  const owner = db.select({ archivedAt: threads.archivedAt }).from(threads).where(eq(threads.id, row.ownerThreadId)).get();
  const ownerThreadDeleted = !owner;
  const ownerThreadArchived = owner?.archivedAt != null;
  return {
    deliverableRef: row.deliverableRef,
    projectId: row.projectId,
    ...(row.title !== null && { title: row.title }),
    ...(row.scopeBoundary !== null && { scopeBoundary: row.scopeBoundary }),
    ownerThreadId: row.ownerThreadId,
    ownerThreadArchived,
    ownerThreadDeleted,
    executable: row.status === "active" && !ownerThreadArchived && !ownerThreadDeleted,
    version: row.version,
    status: row.status,
    ...(row.candidateBaselineJson != null && { candidateBaseline: row.candidateBaselineJson }),
    evidenceRefs: row.evidenceRefsJson,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    closedAt: row.closedAt,
  };
}

function projectReceipt(
  db: SqliteDb,
  row: typeof responsibilityHandoffs.$inferSelect,
): ResponsibilityHandoffReceipt {
  const fromExists = row.fromThreadId === null
    ? true
    : !!db.select({ id: threads.id }).from(threads).where(eq(threads.id, row.fromThreadId)).get();
  return {
    id: row.id,
    deliverableRef: row.deliverableRef,
    version: row.version,
    action: row.action,
    fromThreadId: row.fromThreadId,
    fromThreadDeleted: row.fromThreadId !== null && !fromExists,
    toThreadId: row.toThreadId,
    ...(row.authorizationInputId !== null && { authorizationInputId: row.authorizationInputId }),
    authorizationBasis: row.authorizationBasis,
    operator: row.operator,
    ...(row.candidateBaselineJson != null && { candidateBaseline: row.candidateBaselineJson }),
    evidenceRefs: row.evidenceRefsJson,
    requestKey: row.requestKey,
    createdAt: row.createdAt,
  };
}

function readLateDelegationEvidence(
  db: SqliteDb,
  responsibilities: readonly DeliverableResponsibility[],
  callerThreadId: string,
): LateDelegationEvidence[] {
  const refs = responsibilities.map(item => item.deliverableRef);
  if (!refs.length) return [];
  const byRef = new Map(responsibilities.map(item => [item.deliverableRef, item]));
  const joined = db.select({
    delegation: delegations,
    deliverableRef: deliverableAssociations.deliverableRef,
    deliverableVersion: deliverableAssociations.deliverableVersion,
  }).from(deliverableAssociations)
    .innerJoin(delegations, eq(delegations.id, deliverableAssociations.entityId))
    .where(and(
      eq(deliverableAssociations.entityKind, "delegation"),
      inArray(deliverableAssociations.deliverableRef, refs),
    ))
    .orderBy(desc(delegations.updatedAt), desc(delegations.id))
    .all();
  if (!joined.length) return [];
  const delegationIds = joined.map(entry => entry.delegation.id);
  const dispositionRows = db.select().from(delegationAuditEvents)
    .where(and(inArray(delegationAuditEvents.delegationId, delegationIds), eq(delegationAuditEvents.eventKind, "result_disposition")))
    .orderBy(desc(delegationAuditEvents.createdAt), desc(delegationAuditEvents.id))
    .all();
  const latestDisposition = new Map<string, LateDelegationEvidence["resultDisposition"]>();
  for (const event of dispositionRows) {
    if (latestDisposition.has(event.delegationId)) continue;
    try {
      latestDisposition.set(event.delegationId, JSON.parse(event.payloadJson));
    } catch { /* ignore malformed audit entry */ }
  }
  const results: LateDelegationEvidence[] = [];
  for (const { delegation: row, deliverableRef, deliverableVersion } of joined) {
    const owner = byRef.get(deliverableRef);
    if (!owner) continue;
    if (owner.ownerThreadId !== callerThreadId && row.parentThreadId !== callerThreadId) continue;
    const staleForCurrentOwner =
      row.parentThreadId !== owner.ownerThreadId ||
      deliverableVersion !== owner.version ||
      owner.status !== "active";
    if (!staleForCurrentOwner) continue;
    const parentExists = !!db.select({ id: threads.id }).from(threads).where(eq(threads.id, row.parentThreadId)).get();
    let parsedRefs: unknown[] = [];
    if (row.resultRefJson) {
      try {
        parsedRefs = [JSON.parse(row.resultRefJson)];
      } catch { parsedRefs = []; }
    }
    const disposition = latestDisposition.get(row.id);
    results.push({
      delegationId: row.id,
      handle: row.shortHandle,
      originalParentThreadId: row.parentThreadId,
      childThreadId: row.childThreadId,
      boundRunId: row.boundRunId,
      status: row.status,
      deliverableRef,
      deliverableVersion,
      settledAt: row.settledAt,
      ...(parentExists && row.resultBody !== null && { resultBody: row.resultBody }),
      resultRefs: parsedRefs,
      ...(disposition && { resultDisposition: disposition }),
      staleForCurrentOwner,
    });
  }
  return results;
}

export type StaleResponsibilityCheck =
  | { readonly stale: false }
  | {
    readonly stale: true;
    readonly deliverableRef: string;
    readonly expectedVersion: number;
    readonly currentOwnerThreadId: string | null;
    readonly currentVersion: number | null;
    readonly currentStatus: DeliverableResponsibility["status"] | null;
  };

interface ResolvedDeliverableAssociation {
  readonly deliverableRef: string;
  readonly deliverableVersion: number;
}

function readEntityAssociation(
  db: SqliteDb,
  entityKind: "input" | "delegation",
  entityId: string,
) {
  return db.select().from(deliverableAssociations)
    .where(and(eq(deliverableAssociations.entityKind, entityKind), eq(deliverableAssociations.entityId, entityId)))
    .get() ?? null;
}

export function readDirectInputAssociation(
  db: SqliteDb,
  inputId: string,
): ResolvedDeliverableAssociation | null {
  const direct = readEntityAssociation(db, "input", inputId);
  return direct ? { deliverableRef: direct.deliverableRef, deliverableVersion: direct.deliverableVersion } : null;
}

export function bindDeliverableAssociation(
  tx: WriteTxDb,
  entityKind: "input" | "delegation",
  entityId: string,
  deliverableRef: string,
  ownerThreadId: string,
  at: string,
  versionOverride?: number,
) {
  let version = versionOverride;
  if (version === undefined) {
    const resp = tx.select().from(deliverableResponsibilities)
      .where(eq(deliverableResponsibilities.deliverableRef, deliverableRef)).get();
    if (!resp || resp.status !== "active" || resp.ownerThreadId !== ownerThreadId) {
      throw new RuntimeError(
        "Runtime:PolicyNotAllowed",
        `当前线程未持有交付物 ${deliverableRef} 的有效写入责任。`,
        { reason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale },
      );
    }
    version = resp.version;
  }
  const existing = readEntityAssociation(tx, entityKind, entityId);
  if (existing) {
    if (existing.deliverableRef !== deliverableRef || existing.deliverableVersion !== version) {
      throw new RuntimeError(
        "Runtime:PolicyNotAllowed",
        `实体 ${entityKind}:${entityId} 已关联交付物 ${existing.deliverableRef}@v${existing.deliverableVersion}，拒绝覆盖为 ${deliverableRef}@v${version}。`,
      );
    }
    return;
  }
  tx.insert(deliverableAssociations).values({
    entityKind,
    entityId,
    deliverableRef,
    deliverableVersion: version,
    createdAt: at,
  }).run();
}

function checkAssociationStale(
  db: SqliteDb,
  assoc: ResolvedDeliverableAssociation | null,
  ownerThreadId: string,
): StaleResponsibilityCheck {
  if (!assoc) return { stale: false };
  const resp = db.select().from(deliverableResponsibilities)
    .where(eq(deliverableResponsibilities.deliverableRef, assoc.deliverableRef)).get();
  if (!resp || resp.status !== "active" || resp.ownerThreadId !== ownerThreadId || resp.version !== assoc.deliverableVersion) {
    return {
      stale: true,
      deliverableRef: assoc.deliverableRef,
      expectedVersion: assoc.deliverableVersion,
      currentOwnerThreadId: resp?.ownerThreadId ?? null,
      currentVersion: resp?.version ?? null,
      currentStatus: resp?.status ?? null,
    };
  }
  return { stale: false };
}

/**
 * Resolve effective deliverable association for a delegation.
 * Direct delegation association strictly takes precedence over inherited parent input association.
 */
export function resolveDelegationAssociation(
  db: SqliteDb,
  delegation: Pick<typeof delegations.$inferSelect, "id" | "parentRunId">,
  visited = new Set<string>(),
): ResolvedDeliverableAssociation | null {
  const key = `delegation:${delegation.id}`;
  if (visited.has(key)) return null;
  visited.add(key);
  const direct = readEntityAssociation(db, "delegation", delegation.id);
  if (direct) return { deliverableRef: direct.deliverableRef, deliverableVersion: direct.deliverableVersion };
  const parentRun = db.select({ inputId: runs.inputId }).from(runs).where(eq(runs.id, delegation.parentRunId)).get();
  return parentRun ? resolveInputAssociation(db, parentRun.inputId, visited) : null;
}

/**
 * Resolve effective deliverable association for a thread input, walking unlimited continuation chains
 * and resolving managed child delegation ownership when applicable.
 */
export function resolveInputAssociation(
  db: SqliteDb,
  inputId: string,
  visited = new Set<string>(),
): ResolvedDeliverableAssociation | null {
  let cursorId: string | null = inputId;
  while (cursorId) {
    const currentId: string = cursorId;
    const key = `input:${currentId}`;
    if (visited.has(key)) break;
    visited.add(key);
    const direct = readEntityAssociation(db, "input", currentId);
    if (direct) return { deliverableRef: direct.deliverableRef, deliverableVersion: direct.deliverableVersion };
    const inputRow = db.select({
      id: threadInputs.id,
      threadId: threadInputs.threadId,
      continuationJson: threadInputs.continuationJson,
    }).from(threadInputs).where(eq(threadInputs.id, currentId)).get();
    if (!inputRow) break;
    // Check if this input is a follow-up or initial input for a delegation
    const followUpDel = db.select({ id: delegations.id, parentRunId: delegations.parentRunId })
      .from(delegations).where(eq(delegations.followUpInputId, currentId)).get();
    if (followUpDel) {
      const resolved = resolveDelegationAssociation(db, followUpDel, visited);
      if (resolved) return resolved;
    }
    const runForInput = db.select({ id: runs.id }).from(runs).where(eq(runs.inputId, currentId)).get();
    if (runForInput) {
      const boundDel = db.select({ id: delegations.id, parentRunId: delegations.parentRunId })
        .from(delegations).where(eq(delegations.boundRunId, runForInput.id)).get();
      if (boundDel) {
        const resolved = resolveDelegationAssociation(db, boundDel, visited);
        if (resolved) return resolved;
      }
    }
    if (inputRow.continuationJson?.sourceRunId) {
      const sourceRunId: string = inputRow.continuationJson.sourceRunId;
      const sourceDel = db.select({ id: delegations.id, parentRunId: delegations.parentRunId })
        .from(delegations).where(eq(delegations.boundRunId, sourceRunId)).get();
      if (sourceDel) {
        const resolved = resolveDelegationAssociation(db, sourceDel, visited);
        if (resolved) return resolved;
      }
      const sourceRun = db.select({ inputId: runs.inputId }).from(runs).where(eq(runs.id, sourceRunId)).get();
      cursorId = sourceRun?.inputId ?? null;
      continue;
    }
    break;
  }
  return null;
}

export function assertDeliverableWritableByOwner(
  db: SqliteDb,
  deliverableRef: string,
  ownerThreadId: string,
): ResolvedDeliverableAssociation {
  const resp = db.select().from(deliverableResponsibilities)
    .where(eq(deliverableResponsibilities.deliverableRef, deliverableRef)).get();
  if (!resp || resp.status !== "active" || resp.ownerThreadId !== ownerThreadId) {
    throw new RuntimeError(
      "Runtime:PolicyNotAllowed",
      `当前线程未持有交付物 ${deliverableRef} 的有效写入责任。`,
      { reason: POLICY_NOT_ALLOWED_REASONS.DeliverableResponsibilityStale },
    );
  }
  return { deliverableRef: resp.deliverableRef, deliverableVersion: resp.version };
}

export function resolveParentRunAssociation(
  db: SqliteDb,
  parentRunId: string,
): ResolvedDeliverableAssociation | null {
  const parentRun = db.select({ inputId: runs.inputId }).from(runs).where(eq(runs.id, parentRunId)).get();
  return parentRun ? resolveInputAssociation(db, parentRun.inputId) : null;
}

export function findChildStaleDeliverables(
  db: SqliteDb,
  parentThreadId: string,
  childThreadId: string,
): Extract<StaleResponsibilityCheck, { readonly stale: true }>[] {
  const seen = new Map<string, Extract<StaleResponsibilityCheck, { readonly stale: true }>>();
  const recordIfStale = (assoc: ResolvedDeliverableAssociation | null) => {
    if (!assoc || seen.has(assoc.deliverableRef)) return;
    const stale = checkAssociationStale(db, assoc, parentThreadId);
    if (stale.stale) seen.set(stale.deliverableRef, stale);
  };

  const childDelegations = db.select({
    id: delegations.id,
    parentRunId: delegations.parentRunId,
    followUpInputId: delegations.followUpInputId,
  }).from(delegations)
    .where(and(eq(delegations.parentThreadId, parentThreadId), eq(delegations.childThreadId, childThreadId)))
    .orderBy(asc(delegations.createdAt), asc(delegations.id))
    .all();

  for (const del of childDelegations) {
    recordIfStale(resolveDelegationAssociation(db, del));
    if (del.followUpInputId) {
      recordIfStale(readDirectInputAssociation(db, del.followUpInputId));
    }
  }

  const directChildInputs = db.select({
    deliverableRef: deliverableAssociations.deliverableRef,
    deliverableVersion: deliverableAssociations.deliverableVersion,
  }).from(deliverableAssociations)
    .innerJoin(threadInputs, eq(threadInputs.id, deliverableAssociations.entityId))
    .where(and(
      eq(deliverableAssociations.entityKind, "input"),
      eq(threadInputs.threadId, childThreadId),
    ))
    .orderBy(asc(deliverableAssociations.createdAt), asc(deliverableAssociations.deliverableRef))
    .all();

  for (const assoc of directChildInputs) {
    recordIfStale(assoc);
  }

  return [...seen.values()];
}

export function checkDeliverableAssociationStale(
  db: SqliteDb,
  assoc: ResolvedDeliverableAssociation | null,
  ownerThreadId: string,
): StaleResponsibilityCheck {
  return checkAssociationStale(db, assoc, ownerThreadId);
}

export function checkDelegationResponsibilityStale(
  db: SqliteDb,
  delegation: Pick<typeof delegations.$inferSelect, "id" | "parentRunId" | "parentThreadId">,
): StaleResponsibilityCheck {
  const assoc = resolveDelegationAssociation(db, delegation);
  return checkAssociationStale(db, assoc, delegation.parentThreadId);
}

export function checkInputResponsibilityStale(
  db: SqliteDb,
  inputId: string,
  threadId: string,
  runId?: string,
  delegationHint?: Pick<typeof delegations.$inferSelect, "id" | "parentRunId" | "parentThreadId"> | null,
  runtimeMode?: RuntimeMode,
): StaleResponsibilityCheck {
  // Authorized read-only verification/investigation never revives write authority.
  if (runtimeMode === "read-only") return { stale: false };

  // Determine whether this input belongs to a managed child thread; if so, ownership is checked against parentThreadId.
  let ownerThreadId = threadId;
  let effectiveDelegation = delegationHint ?? null;
  if (effectiveDelegation) {
    ownerThreadId = effectiveDelegation.parentThreadId;
  } else {
    const threadRow = db.select({ parentThreadId: threads.parentThreadId, readOnly: threads.readOnly })
      .from(threads).where(eq(threads.id, threadId)).get();
    if (threadRow?.readOnly && threadRow.parentThreadId) {
      ownerThreadId = threadRow.parentThreadId;
      effectiveDelegation =
        db.select({ id: delegations.id, parentRunId: delegations.parentRunId, parentThreadId: delegations.parentThreadId })
          .from(delegations).where(eq(delegations.followUpInputId, inputId)).get()
        ?? (runId
          ? db.select({ id: delegations.id, parentRunId: delegations.parentRunId, parentThreadId: delegations.parentThreadId })
            .from(delegations).where(eq(delegations.boundRunId, runId)).get()
          : undefined)
        ?? null;
      // Never guess by querying the child thread's latest delegation; reused members running
      // unrelated tasks must not inherit a prior stale delegation. Multi-hop continuations are
      // resolved strictly along exact continuation links by resolveInputAssociation below.
    }
  }

  // Direct association on the input itself takes precedence if explicitly bound.
  const directInput = readEntityAssociation(db, "input", inputId);
  if (directInput) {
    return checkAssociationStale(db, {
      deliverableRef: directInput.deliverableRef,
      deliverableVersion: directInput.deliverableVersion,
    }, ownerThreadId);
  }
  // If bound to a specific delegation, resolve that delegation (direct delegation beats parent input).
  if (effectiveDelegation) {
    const delAssoc = resolveDelegationAssociation(db, effectiveDelegation);
    if (delAssoc) return checkAssociationStale(db, delAssoc, ownerThreadId);
  }
  const inputAssoc = resolveInputAssociation(db, inputId);
  return checkAssociationStale(db, inputAssoc, ownerThreadId);
}

/**
 * Idempotently record late_transferred_result audit + late_delegation_notice marker for a stale delegation.
 * Keyed by (delegationId, deliverableRef, currentVersion) so restarts or re-reconciliation never duplicate.
 */
export function recordLateTransferredDelegation(
  tx: WriteTxDb,
  row: typeof delegations.$inferSelect,
  stale: Extract<StaleResponsibilityCheck, { readonly stale: true }>,
  at: string,
): boolean {
  const effectiveVersion = stale.currentVersion ?? stale.expectedVersion;
  const existingAudit = tx.select({ id: delegationAuditEvents.id })
    .from(delegationAuditEvents)
    .where(and(
      eq(delegationAuditEvents.delegationId, row.id),
      eq(delegationAuditEvents.eventKind, "late_transferred_result"),
      sql`json_extract(${delegationAuditEvents.payloadJson}, '$.deliverableRef') = ${stale.deliverableRef}`,
      sql`COALESCE(json_extract(${delegationAuditEvents.payloadJson}, '$.currentVersion'), json_extract(${delegationAuditEvents.payloadJson}, '$.expectedVersion')) = ${effectiveVersion}`,
    ))
    .get();
  if (existingAudit) return false;

  tx.insert(delegationAuditEvents).values({
    id: randomUUID(),
    delegationId: row.id,
    runId: row.boundRunId,
    attemptId: row.boundAttemptId,
    eventKind: "late_transferred_result",
    createdAt: at,
    payloadJson: JSON.stringify({
      deliverableRef: stale.deliverableRef,
      expectedVersion: stale.expectedVersion,
      currentOwnerThreadId: stale.currentOwnerThreadId,
      currentVersion: stale.currentVersion,
      currentStatus: stale.currentStatus,
      status: row.status,
    }),
  }).run();

  if (stale.currentOwnerThreadId && stale.currentOwnerThreadId !== row.parentThreadId) {
    const ownerExists = tx.select({ id: threads.id }).from(threads).where(eq(threads.id, stale.currentOwnerThreadId)).get();
    if (ownerExists) {
      appendThreadEvent(tx, stale.currentOwnerThreadId, {
        kind: "systemMarkerRecorded",
        marker: {
          markerKind: "late_delegation_notice",
          deliverableRef: stale.deliverableRef,
          version: effectiveVersion,
          delegationId: row.id,
          handle: row.shortHandle,
          originalParentThreadId: row.parentThreadId,
          status: row.status,
        },
      }, at);
    }
  }
  return true;
}

function formatDelegationBatchFields(rows: readonly (typeof delegations.$inferSelect)[]) {
  return {
    delegationId: rows[0]!.id,
    delegationMetaJson: rows.map((row): DelegationResultMeta => ({
      delegationId: row.id,
      boundRunId: row.boundRunId!,
      boundAttemptId: row.boundAttemptId,
    })),
    prompt: rows.map(row =>
      row.status === "blocked" ? `${row.shortHandle}: 子成员提问，请用 agent_ps 查看，普通问题可用 agent_answer 回答。` :
      `[${row.runtimeMode}] ${row.shortHandle}: ${row.status}`).join("\n"),
  };
}

/**
 * Re-verify queued delegation_result notification batches against current deliverable ownership.
 * Splits mixed batches: removes transferred delegations (idempotently recording late evidence for the new owner)
 * while preserving unrelated delegations on the original parent thread. Cancels the batch only if empty.
 */
export function reconcileQueuedDelegationNotifications(
  tx: WriteTxDb,
  filter: { readonly parentThreadId?: string; readonly inputId?: string },
  at: string,
): {
  readonly changed: boolean;
  readonly cancelledInputIds: readonly string[];
  readonly firstStale?: Extract<StaleResponsibilityCheck, { readonly stale: true }>;
} {
  const conditions = [
    eq(threadInputs.sourceKind, "delegation_result"),
    eq(threadInputs.status, "queued"),
    filter.parentThreadId ? eq(threadInputs.threadId, filter.parentThreadId) : undefined,
    filter.inputId ? eq(threadInputs.id, filter.inputId) : undefined,
  ].filter((clause): clause is NonNullable<typeof clause> => clause !== undefined);

  const queuedBatches = tx.select().from(threadInputs).where(and(...conditions)).all();
  let changed = false;
  const cancelledInputIds: string[] = [];
  let firstStale: Extract<StaleResponsibilityCheck, { readonly stale: true }> | undefined;

  for (const input of queuedBatches) {
    const meta = input.delegationMetaJson ?? [];
    if (!meta.length) continue;
    const ids = meta.map(item => item.delegationId);
    const delRows = tx.select().from(delegations).where(inArray(delegations.id, ids)).all();
    const byId = new Map(delRows.map(row => [row.id, row]));

    const validRows: (typeof delegations.$inferSelect)[] = [];
    const staleEntries: { row: typeof delegations.$inferSelect; stale: Extract<StaleResponsibilityCheck, { readonly stale: true }> }[] = [];

    for (const item of meta) {
      const delRow = byId.get(item.delegationId);
      if (!delRow) continue;
      const stale = checkDelegationResponsibilityStale(tx, delRow);
      if (stale.stale) {
        firstStale ??= stale;
        staleEntries.push({ row: delRow, stale });
      } else {
        validRows.push(delRow);
      }
    }

    if (!staleEntries.length) continue;
    changed = true;

    for (const { row, stale } of staleEntries) {
      endNotification(tx, row, "transferred", at);
      tx.update(delegations).set({ notifiedInputId: null, updatedAt: at })
        .where(and(eq(delegations.id, row.id), eq(delegations.notifiedInputId, input.id))).run();
      recordLateTransferredDelegation(tx, row, stale, at);
    }

    if (validRows.length > 0) {
      tx.update(threadInputs).set({
        ...formatDelegationBatchFields(validRows),
        updatedAt: at,
      }).where(eq(threadInputs.id, input.id)).run();
    } else {
      tx.update(threadInputs).set({ status: "cancelled", updatedAt: at }).where(eq(threadInputs.id, input.id)).run();
      const reserved = tx.update(runs).set({ status: "cancelled", finishedAt: at })
        .where(and(eq(runs.inputId, input.id), eq(runs.status, "queued"))).returning().get();
      if (reserved) appendThreadEvent(tx, reserved.threadId, { kind: "runUpdated", run: toRun(reserved) }, at);
      cancelledInputIds.push(input.id);
    }
  }
  return { changed, cancelledInputIds, ...(firstStale && { firstStale }) };
}

function findSpawnedDelegationsForInput(
  tx: WriteTxDb,
  inputId: string,
  threadId: string,
): { readonly id: string; readonly shortHandle: string; readonly status: string }[] {
  const descendantRunIds = new Set<string>();
  const frontierRunIds: string[] = [];
  const directRuns = tx.select({ id: runs.id }).from(runs)
    .where(and(eq(runs.inputId, inputId), eq(runs.threadId, threadId)))
    .all();
  for (const r of directRuns) {
    if (!descendantRunIds.has(r.id)) {
      descendantRunIds.add(r.id);
      frontierRunIds.push(r.id);
    }
  }
  if (frontierRunIds.length > 0) {
    const allContinuations = tx.select({
      id: threadInputs.id,
      continuationJson: threadInputs.continuationJson,
    }).from(threadInputs)
      .where(and(
        eq(threadInputs.threadId, threadId),
        eq(threadInputs.sourceKind, "continuation"),
      ))
      .all();
    const contBySourceRun = new Map<string, string[]>();
    for (const ci of allContinuations) {
      const src = ci.continuationJson?.sourceRunId;
      if (!src) continue;
      const list = contBySourceRun.get(src);
      if (list) list.push(ci.id);
      else contBySourceRun.set(src, [ci.id]);
    }
    const visitedContinuationInputs = new Set<string>([inputId]);
    while (frontierRunIds.length > 0) {
      const batch = frontierRunIds.splice(0, frontierRunIds.length);
      const newInputIds: string[] = [];
      for (const runId of batch) {
        for (const ciId of contBySourceRun.get(runId) ?? []) {
          if (!visitedContinuationInputs.has(ciId)) {
            visitedContinuationInputs.add(ciId);
            newInputIds.push(ciId);
          }
        }
      }
      if (!newInputIds.length) break;
      const nextRuns = tx.select({ id: runs.id }).from(runs)
        .where(and(eq(runs.threadId, threadId), inArray(runs.inputId, newInputIds)))
        .all();
      for (const r of nextRuns) {
        if (!descendantRunIds.has(r.id)) {
          descendantRunIds.add(r.id);
          frontierRunIds.push(r.id);
        }
      }
    }
  }
  if (descendantRunIds.size === 0) return [];
  return tx.select({
    id: delegations.id,
    shortHandle: delegations.shortHandle,
    status: delegations.status,
  }).from(delegations)
    .where(and(
      eq(delegations.parentThreadId, threadId),
      inArray(delegations.parentRunId, [...descendantRunIds]),
    ))
    .all();
}

interface AuthoritativeDelegationTarget {
  readonly id: string;
  readonly shortHandle: string;
  readonly title?: string;
  readonly role?: string;
  readonly status: string;
  readonly runtimeMode: string;
  readonly taskSummary?: string;
  readonly boundDeliverable?: string;
}

const MAX_TARGET_SUMMARY_CHARS = 160;

function summarizeTargetPrompt(prompt: string | null | undefined): string | undefined {
  if (!prompt) return undefined;
  const normalized = prompt.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length <= MAX_TARGET_SUMMARY_CHARS) return normalized;
  return normalized.slice(0, MAX_TARGET_SUMMARY_CHARS - 1).trimEnd() + "…";
}

function readAuthoritativeDelegationTargets(
  tx: WriteTxDb,
  parentThreadId: string,
): AuthoritativeDelegationTarget[] {
  const rows = tx.select({
    id: delegations.id,
    shortHandle: delegations.shortHandle,
    title: delegations.title,
    role: delegations.role,
    status: delegations.status,
    runtimeMode: delegations.runtimeMode,
    followUpInputId: delegations.followUpInputId,
    boundRunId: delegations.boundRunId,
  }).from(delegations)
    .where(eq(delegations.parentThreadId, parentThreadId))
    .orderBy(asc(delegations.createdAt), asc(delegations.id))
    .all();
  if (!rows.length) return [];

  const delegationIds = rows.map(row => row.id);
  const assocRows = tx.select({
    entityId: deliverableAssociations.entityId,
    deliverableRef: deliverableAssociations.deliverableRef,
    deliverableVersion: deliverableAssociations.deliverableVersion,
  }).from(deliverableAssociations)
    .where(and(
      eq(deliverableAssociations.entityKind, "delegation"),
      inArray(deliverableAssociations.entityId, delegationIds),
    ))
    .all();
  const boundById = new Map<string, string>();
  for (const assoc of assocRows) {
    boundById.set(assoc.entityId, `${assoc.deliverableRef}@v${assoc.deliverableVersion}`);
  }

  const runIds = [...new Set(rows.flatMap(row => (!row.followUpInputId && row.boundRunId ? [row.boundRunId] : [])))];
  const runInputById = runIds.length
    ? new Map(
      tx.select({ id: runs.id, inputId: runs.inputId }).from(runs)
        .where(inArray(runs.id, runIds)).all()
        .map(item => [item.id, item.inputId] as const),
    )
    : new Map<string, string>();
  const inputIdByDelegation = new Map<string, string>();
  for (const row of rows) {
    const inputId = row.followUpInputId ?? (row.boundRunId ? runInputById.get(row.boundRunId) : undefined);
    if (inputId) inputIdByDelegation.set(row.id, inputId);
  }
  const inputIds = [...new Set(inputIdByDelegation.values())];
  const promptByInputId = inputIds.length
    ? new Map(
      tx.select({ id: threadInputs.id, prompt: threadInputs.prompt }).from(threadInputs)
        .where(inArray(threadInputs.id, inputIds)).all()
        .map(item => [item.id, item.prompt] as const),
    )
    : new Map<string, string>();

  return rows.map(row => {
    const title = row.title?.trim() || undefined;
    const role = row.role?.trim() || undefined;
    const inputId = inputIdByDelegation.get(row.id);
    const taskSummary = inputId ? summarizeTargetPrompt(promptByInputId.get(inputId)) : undefined;
    const boundDeliverable = boundById.get(row.id);
    return {
      id: row.id,
      shortHandle: row.shortHandle,
      ...(title && { title }),
      ...(role && { role }),
      status: row.status,
      runtimeMode: row.runtimeMode,
      ...(taskSummary && { taskSummary }),
      ...(boundDeliverable && { boundDeliverable }),
    };
  });
}

function formatAuthoritativeDelegationLine(item: AuthoritativeDelegationTarget): string {
  const parts = [`- ${item.shortHandle} (${item.id})`, `状态: ${item.status} [${item.runtimeMode}]`];
  if (item.title) parts.push(`标题: ${item.title}`);
  if (item.role) parts.push(`角色: ${item.role}`);
  if (item.boundDeliverable) parts.push(`已绑定交付: ${item.boundDeliverable}`);
  if (item.taskSummary) parts.push(`摘要: ${item.taskSummary}`);
  return parts.join(" | ");
}

function validateTransferAssociations(
  tx: WriteTxDb,
  input: HandoffTransferBody,
  expectedOwnerThreadId: string | null,
  priorVersion: number,
  auth: ResponsibilityTransferAuth,
): string | null {
  const associatedDelegationSet = new Set(input.associatedDelegationIds ?? []);
  for (const delegationId of associatedDelegationSet) {
    const del = tx.select({ id: delegations.id, parentThreadId: delegations.parentThreadId })
      .from(delegations).where(eq(delegations.id, delegationId)).get();
    if (!del) return `关联委派 ${delegationId} 不存在。`;
    if (expectedOwnerThreadId && del.parentThreadId !== expectedOwnerThreadId) {
      return `关联委派 ${delegationId} 归属线程 ${del.parentThreadId}，与原责任线程 ${expectedOwnerThreadId} 不一致。`;
    }
    const existing = readEntityAssociation(tx, "delegation", delegationId);
    if (existing && (existing.deliverableRef !== input.deliverableRef || existing.deliverableVersion !== priorVersion)) {
      return `关联委派 ${delegationId} 已绑定交付物 ${existing.deliverableRef}@v${existing.deliverableVersion}，存在关联冲突。`;
    }
  }
  for (const inputId of input.associatedInputIds ?? []) {
    const inp = tx.select({
      id: threadInputs.id,
      threadId: threadInputs.threadId,
      sourceKind: threadInputs.sourceKind,
    }).from(threadInputs).where(eq(threadInputs.id, inputId)).get();
    if (!inp) return `关联输入 ${inputId} 不存在。`;
    if (inp.sourceKind === "delegation_result") {
      return `关联输入 ${inputId} 是系统委派回执合并通知，不能直接绑定交付责任；请改为在 associatedDelegationIds 中列出具体委派 ID。`;
    }
    if (expectedOwnerThreadId && inp.threadId !== expectedOwnerThreadId) {
      const inpThread = tx.select({ parentThreadId: threads.parentThreadId, readOnly: threads.readOnly }).from(threads)
        .where(eq(threads.id, inp.threadId)).get();
      if (!inpThread?.readOnly || inpThread.parentThreadId !== expectedOwnerThreadId) {
        return `关联输入 ${inputId} 归属线程 ${inp.threadId}，与原责任线程 ${expectedOwnerThreadId} 不一致。`;
      }
    }
    const existing = readEntityAssociation(tx, "input", inputId);
    if (existing && (existing.deliverableRef !== input.deliverableRef || existing.deliverableVersion !== priorVersion)) {
      return `关联输入 ${inputId} 已绑定交付物 ${existing.deliverableRef}@v${existing.deliverableVersion}，存在关联冲突。`;
    }
    const spawned = findSpawnedDelegationsForInput(tx, inputId, inp.threadId);
    const unboundSpawned = spawned.filter(del => del.status !== "cancelled" && !readEntityAssociation(tx, "delegation", del.id));
    if (associatedDelegationSet.size > 0) {
      const unincludedSiblings = unboundSpawned.filter(del => !associatedDelegationSet.has(del.id));
      if (unincludedSiblings.length > 0) {
        const siblingLabels = unincludedSiblings.map(del => `${del.shortHandle}(${del.id})`).join("、");
        if (auth.callerKind === "agent" && auth.callerThreadId === inp.threadId) {
          const authoritative = readAuthoritativeDelegationTargets(tx, inp.threadId);
          const nonCancelled = authoritative.filter(item => item.status !== "cancelled");
          auth.onTargetsPresented?.(authoritative.map(item => item.id));
          return [
            `关联输入 ${inputId} 同时派生了未列入 associatedDelegationIds 的其他委派（${siblingLabels}）；绑定该共同父输入会导致未移交委派一并转走（本次移交未生效）。`,
            `权威委派清单：\n${nonCancelled.map(formatAuthoritativeDelegationLine).join("\n")}`,
            `仅移交部分委派时请移除该共同父输入并只传目标 associatedDelegationIds；仅在整轮所有派生委派都归属本次移交时才可同时关联该父输入与全部派生委派 ID，确认后直接重新调用 handoff_transfer 提交。`,
          ].join("\n");
        }
        return `关联输入 ${inputId} 同时派生了未列入 associatedDelegationIds 的其他委派（${siblingLabels}）；绑定该共同父输入会导致未移交委派一并转走。仅移交部分委派时请移除该共同父输入并只传 associatedDelegationIds；仅在整轮所有派生委派都归属本次移交时才可同时关联该父输入。`;
      }
    } else if (auth.callerKind === "agent" && unboundSpawned.length >= 2) {
      if (auth.callerThreadId === inp.threadId) {
        const authoritative = readAuthoritativeDelegationTargets(tx, inp.threadId);
        const nonCancelled = authoritative.filter(item => item.status !== "cancelled");
        auth.onTargetsPresented?.(authoritative.map(item => item.id));
        return [
          `关联输入 ${inputId} 派生了多个未绑定委派，仅传共同父输入而未列 associatedDelegationIds 存在歧义并会导致全部派生委派一并转走（本次移交未生效）。`,
          `权威委派清单：\n${nonCancelled.map(formatAuthoritativeDelegationLine).join("\n")}`,
          `仅移交部分委派时请移除该共同父输入并只传目标 associatedDelegationIds；若确需整轮整体移交，请保留该父输入并在 associatedDelegationIds 中显式列出全部目标委派 ID 后重新调用 handoff_transfer 提交。`,
        ].join("\n");
      }
      return `关联输入 ${inputId} 派生了多个未绑定委派，仅传共同父输入而未列 associatedDelegationIds 存在歧义；仅移交部分委派时请移除该父输入并只传目标 associatedDelegationIds，整轮整体移交时请同时显式列出全部派生委派 ID。`;
    }
  }
  return null;
}

function verifyAgentDelegationTargets(
  tx: WriteTxDb,
  input: HandoffTransferBody,
  action: ResponsibilityTransferAction,
  sourceThreadId: string | null,
  auth: ResponsibilityTransferAuth,
): string | null {
  if (auth.callerKind !== "agent" || !sourceThreadId || auth.callerThreadId !== sourceThreadId) return null;
  const authoritative = readAuthoritativeDelegationTargets(tx, sourceThreadId);
  const nonCancelled = authoritative.filter(item => item.status !== "cancelled");
  if (nonCancelled.length < 2) return null;

  const requestedIds = input.associatedDelegationIds ?? [];
  const requestedInputIds = input.associatedInputIds ?? [];
  if (action === "complete" || action === "terminate") {
    if (requestedIds.length === 0 && requestedInputIds.length === 0) return null;
  } else if (requestedIds.length === 0 && requestedInputIds.length === 0) {
    const unboundNonCancelled = nonCancelled.filter(item => !item.boundDeliverable);
    if (unboundNonCancelled.length < 2) return null;
  }

  const verifiedIds = auth.verifiedDelegationIds;
  const isVerified = requestedIds.length > 0
    ? requestedIds.every(id => verifiedIds?.has(id) === true)
    : nonCancelled.every(item => verifiedIds?.has(item.id) === true);
  if (isVerified) return null;

  auth.onTargetsPresented?.(authoritative.map(item => item.id));
  const byId = new Map(authoritative.map(item => [item.id, item]));
  const requestedSummary = requestedIds.length > 0
    ? `本次请求尝试关联的委派：\n${requestedIds.map(id => {
      const target = byId.get(id);
      return target ? formatAuthoritativeDelegationLine(target) : `- (${id})`;
    }).join("\n")}`
    : "本次请求未指定 associatedDelegationIds。";
  return [
    `当前线程存在多个未取消委派且本轮尚未核对权威目标身份，本次移交未生效（无副作用）。`,
    requestedSummary,
    `当前线程权威委派清单：\n${nonCancelled.map(formatAuthoritativeDelegationLine).join("\n")}`,
    `请对照上方权威委派清单核对交付物 ${input.deliverableRef} 实际对应的 delegationId 与范围（仅移交部分委派时勿附带共同父输入），确认无误后在当前轮次直接重新调用 handoff_transfer 提交。`,
  ].join("\n");
}

function recordTransferAssociations(
  tx: WriteTxDb,
  input: HandoffTransferBody,
  priorVersion: number,
  at: string,
) {
  for (const delegationId of input.associatedDelegationIds ?? []) {
    const existing = readEntityAssociation(tx, "delegation", delegationId);
    if (!existing) {
      tx.insert(deliverableAssociations).values({
        entityKind: "delegation",
        entityId: delegationId,
        deliverableRef: input.deliverableRef,
        deliverableVersion: priorVersion,
        createdAt: at,
      }).run();
    }
  }
  for (const inputId of input.associatedInputIds ?? []) {
    const existing = readEntityAssociation(tx, "input", inputId);
    if (!existing) {
      tx.insert(deliverableAssociations).values({
        entityKind: "input",
        entityId: inputId,
        deliverableRef: input.deliverableRef,
        deliverableVersion: priorVersion,
        createdAt: at,
      }).run();
    }
  }
}

function recordAuditMarker(
  tx: WriteTxDb,
  threadId: string | null,
  marker: {
    deliverableRef: string;
    version: number;
    action: ResponsibilityTransferAction;
    fromThreadId: string | null;
    toThreadId: string;
    operator: string;
    authorizationBasis: string;
  },
  at: string,
) {
  if (!threadId) return;
  const exists = tx.select({ id: threads.id }).from(threads).where(eq(threads.id, threadId)).get();
  if (!exists) return;
  appendThreadEvent(tx, threadId, {
    kind: "systemMarkerRecorded",
    marker: { markerKind: "responsibility_handoff", ...marker },
  }, at);
}

function resolveEffectiveAuthorizedPeers(
  db: SqliteDb,
  callerThread: typeof threads.$inferSelect,
  passedPeers?: ReadonlySet<string>,
): ReadonlySet<string> {
  const merged = new Set<string>(passedPeers);
  if (!callerThread.readOnly && callerThread.parentThreadId === null) {
    const binding = callerThread.projectId === null
      ? { projectId: null, worktreeId: null } as const
      : { projectId: callerThread.projectId, worktreeId: callerThread.worktreeId } as const;
    const livePeers = listAuthorizedReferenceIds(db, callerThread.id, binding);
    for (const id of livePeers) merged.add(id);
  }
  return merged;
}

function isHistoricalParticipant(
  db: SqliteDb,
  deliverableRef: string,
  threadId: string,
): boolean {
  return !!db.select({ id: responsibilityHandoffs.id }).from(responsibilityHandoffs)
    .where(and(
      eq(responsibilityHandoffs.deliverableRef, deliverableRef),
      or(eq(responsibilityHandoffs.fromThreadId, threadId), eq(responsibilityHandoffs.toThreadId, threadId)),
    ))
    .get();
}

function isDeliverableVisible(
  db: SqliteDb,
  row: typeof deliverableResponsibilities.$inferSelect,
  scope: ResponsibilityReadScope,
  authorizedPeers: ReadonlySet<string>,
): boolean {
  if (row.ownerThreadId === scope.callerThreadId) return true;
  if (authorizedPeers.has(row.ownerThreadId) && row.projectId === scope.projectId) return true;
  return isHistoricalParticipant(db, row.deliverableRef, scope.callerThreadId);
}

function resolveCallerUserInputId(
  tx: WriteTxDb,
  callerThreadId: string,
  callerRunId?: string,
): string | null {
  if (callerRunId) {
    let runId: string | null = callerRunId;
    const visited = new Set<string>();
    while (runId && !visited.has(runId)) {
      visited.add(runId);
      const run = tx.select({ inputId: runs.inputId }).from(runs)
        .where(and(eq(runs.id, runId), eq(runs.threadId, callerThreadId)))
        .get();
      if (!run) break;
      const inp = tx.select({
        id: threadInputs.id,
        sourceKind: threadInputs.sourceKind,
        status: threadInputs.status,
        continuationJson: threadInputs.continuationJson,
      }).from(threadInputs).where(eq(threadInputs.id, run.inputId)).get();
      if (!inp) break;
      if (inp.sourceKind === "user" && inp.status !== "cancelled") return inp.id;
      runId = inp.continuationJson?.sourceRunId ?? null;
    }
  }
  const latest = tx.select({ id: threadInputs.id })
    .from(threadInputs)
    .where(and(
      eq(threadInputs.threadId, callerThreadId),
      eq(threadInputs.sourceKind, "user"),
      eq(threadInputs.status, "dispatched"),
    ))
    .orderBy(desc(threadInputs.createdAt), desc(threadInputs.id))
    .get();
  return latest?.id ?? null;
}

type TraceabilityInputResult =
  | { readonly ok: true; readonly authorizationInputId: string | null }
  | { readonly ok: false; readonly reason: string };

function resolveTraceabilityUserInput(
  tx: WriteTxDb,
  input: HandoffTransferBody,
  auth: ResponsibilityTransferAuth,
  relatedThreadIds: ReadonlySet<string>,
): TraceabilityInputResult {
  if (!input.authorizationInputId) {
    if (auth.callerKind === "agent") {
      return {
        ok: true,
        authorizationInputId: resolveCallerUserInputId(tx, auth.callerThreadId, auth.callerRunId),
      };
    }
    return { ok: true, authorizationInputId: null };
  }
  const authInput = tx.select({
    id: threadInputs.id,
    threadId: threadInputs.threadId,
    sourceKind: threadInputs.sourceKind,
    status: threadInputs.status,
  }).from(threadInputs).where(eq(threadInputs.id, input.authorizationInputId)).get();
  if (!authInput || authInput.sourceKind !== "user") {
    return {
      ok: false,
      reason: `原输入引用 ${input.authorizationInputId} 不存在或并非真实用户输入。`,
    };
  }
  if (auth.callerKind === "agent") {
    if (authInput.threadId !== auth.callerThreadId || authInput.status !== "dispatched") {
      return {
        ok: false,
        reason: `原输入引用 ${input.authorizationInputId} 必须是当前调用线程已派发的真实用户输入。`,
      };
    }
    return { ok: true, authorizationInputId: authInput.id };
  }
  if (authInput.status === "cancelled" || !relatedThreadIds.has(authInput.threadId)) {
    return {
      ok: false,
      reason: `原输入引用 ${input.authorizationInputId} 已取消或不属于本次交接相关线程。`,
    };
  }
  return { ok: true, authorizationInputId: authInput.id };
}

function normalizeCheckoutPath(cwd: string | null | undefined): string | null {
  if (!cwd) return null;
  try {
    return realpathSync(cwd);
  } catch {
    return resolve(cwd);
  }
}

function resolveThreadCheckoutPath(db: SqliteDb, threadId: string): string | null {
  const threadRow = db.select({ projectId: threads.projectId, worktreeId: threads.worktreeId })
    .from(threads).where(eq(threads.id, threadId)).get();
  if (threadRow?.worktreeId) {
    const slot = db.select({ checkoutPath: worktreeSlots.checkoutPath })
      .from(worktreeSlots).where(eq(worktreeSlots.id, threadRow.worktreeId)).get();
    if (slot?.checkoutPath) return normalizeCheckoutPath(slot.checkoutPath);
  }
  if (threadRow?.projectId) {
    const project = db.select({ workspaceRoot: projects.workspaceRoot })
      .from(projects).where(eq(projects.id, threadRow.projectId)).get();
    if (project?.workspaceRoot) return normalizeCheckoutPath(project.workspaceRoot);
  }
  const latestRun = db.select({ firstContextJson: runs.firstContextJson })
    .from(runs).where(eq(runs.threadId, threadId))
    .orderBy(desc(runs.createdAt), desc(runs.id)).get();
  return normalizeCheckoutPath(latestRun?.firstContextJson.policy.cwd);
}

function resolveChildDelegationCwd(
  db: SqliteDb,
  del: Pick<typeof delegations.$inferSelect, "boundRunId" | "childThreadId" | "adoptionSnapshotJson">,
): string | null {
  if (del.boundRunId) {
    const boundRun = db.select({ firstContextJson: runs.firstContextJson })
      .from(runs).where(eq(runs.id, del.boundRunId)).get();
    const cwd = normalizeCheckoutPath(boundRun?.firstContextJson.policy.cwd);
    if (cwd) return cwd;
  }
  const latestChildRun = db.select({ firstContextJson: runs.firstContextJson })
    .from(runs).where(eq(runs.threadId, del.childThreadId))
    .orderBy(desc(runs.createdAt), desc(runs.id)).get();
  const latestCwd = normalizeCheckoutPath(latestChildRun?.firstContextJson.policy.cwd);
  if (latestCwd) return latestCwd;
  const snapshotCwd = normalizeCheckoutPath(del.adoptionSnapshotJson?.cwd);
  if (snapshotCwd) return snapshotCwd;
  return resolveThreadCheckoutPath(db, del.childThreadId);
}

function classifyRelevantChildWriters(
  db: SqliteDb,
  input: {
    readonly sourceThreadId: string;
    readonly deliverableRef: string;
    readonly associatedDelegationIds?: readonly string[];
    readonly associatedInputIds?: readonly string[];
    readonly candidateCheckoutPaths: readonly (string | null | undefined)[];
  },
): RelevantChildWriter[] {
  const explicitSet = new Set(input.associatedDelegationIds ?? []);
  const protectedCwds = new Set<string>();
  for (const path of input.candidateCheckoutPaths) {
    const normalized = normalizeCheckoutPath(path);
    if (normalized) protectedCwds.add(normalized);
  }
  const activeStatuses = new Set<string>(DELEGATION_ACTIVE_STATUSES);
  const childDelegations = db.select().from(delegations)
    .where(eq(delegations.parentThreadId, input.sourceThreadId))
    .all();

  const resolvedAssocs = new Map<string, ResolvedDeliverableAssociation | null>();
  const associatedChildThreadIds = new Set<string>();
  const writableChildThreadIds = new Set<string>();
  for (const del of childDelegations) {
    if (del.runtimeMode === "read-only") continue;
    writableChildThreadIds.add(del.childThreadId);
    const assoc = resolveDelegationAssociation(db, del)
      ?? (del.followUpInputId ? readDirectInputAssociation(db, del.followUpInputId) : null);
    resolvedAssocs.set(del.id, assoc);
    if (explicitSet.has(del.id) || assoc?.deliverableRef === input.deliverableRef) {
      associatedChildThreadIds.add(del.childThreadId);
    }
  }
  if (input.associatedInputIds?.length && writableChildThreadIds.size > 0) {
    const inputRows = db.select({ threadId: threadInputs.threadId })
      .from(threadInputs)
      .where(inArray(threadInputs.id, [...input.associatedInputIds]))
      .all();
    for (const row of inputRows) {
      if (writableChildThreadIds.has(row.threadId)) associatedChildThreadIds.add(row.threadId);
    }
  }

  const relevant: RelevantChildWriter[] = [];
  for (const del of childDelegations) {
    if (del.runtimeMode === "read-only") continue;
    const isDelActive = activeStatuses.has(del.status);
    const isActive = isDelActive || readActiveRun(db, del.childThreadId) !== null;
    const assoc = resolvedAssocs.get(del.id) ?? null;
    const childCwd = resolveChildDelegationCwd(db, del);
    const isExplicitOrSameDeliverable = explicitSet.has(del.id) || assoc?.deliverableRef === input.deliverableRef;
    const isUnattributedOnAssociatedMember =
      associatedChildThreadIds.has(del.childThreadId) &&
      !isExplicitOrSameDeliverable &&
      assoc === null &&
      isDelActive;
    let reason: RelevantChildWriter["reason"] | null = null;
    if (isExplicitOrSameDeliverable) {
      reason = "associated_deliverable";
    } else if (isUnattributedOnAssociatedMember) {
      reason = "unattributed_member_writer";
    } else if (!childCwd || protectedCwds.size === 0) {
      reason = "undetermined_checkout";
    } else if (protectedCwds.has(childCwd)) {
      reason = "same_checkout";
    }
    if (!reason) continue;
    relevant.push({
      delegationId: del.id,
      handle: del.shortHandle,
      childThreadId: del.childThreadId,
      childCwd,
      isActive,
      reason,
    });
  }
  return relevant;
}

function checkAssociatedWritersIdle(
  tx: WriteTxDb,
  sourceThreadId: string | null | undefined,
  input: HandoffTransferBody,
  auth: ResponsibilityTransferAuth,
  preflight: ResponsibilityTransferPreflight,
  currentProjected: DeliverableResponsibility | null,
): Extract<HandoffTransferResult, { readonly kind: "blocked" }> | null {
  if (!sourceThreadId) return null;
  const activeRun = readActiveRun(tx, sourceThreadId);
  if (activeRun && !(sourceThreadId === auth.callerThreadId && auth.callerRunId && activeRun.runId === auth.callerRunId)) {
    const activeRunRow = tx.select({ firstContextJson: runs.firstContextJson })
      .from(runs).where(eq(runs.id, activeRun.runId)).get();
    if (activeRunRow?.firstContextJson.policy.runtimeMode !== "read-only") {
      return {
        kind: "blocked",
        reason: "writer_active",
        current: currentProjected,
        message: `原责任线程 ${sourceThreadId} 仍有活动写入运行，请先中断或等待写者退出后再正式操作。`,
      };
    }
  }
  const sourceCheckoutPath = resolveThreadCheckoutPath(tx, sourceThreadId);
  const relevantWriters = classifyRelevantChildWriters(tx, {
    sourceThreadId,
    deliverableRef: input.deliverableRef,
    ...(input.associatedDelegationIds && { associatedDelegationIds: input.associatedDelegationIds }),
    ...(input.associatedInputIds && { associatedInputIds: input.associatedInputIds }),
    candidateCheckoutPaths: [
      preflight.verifiedCandidate?.checkoutPath,
      preflight.candidateCheckoutPath,
      input.candidateBaseline?.checkoutPath,
      sourceCheckoutPath,
    ],
  });
  for (const writer of relevantWriters) {
    if (!writer.isActive) continue;
    const detail = writer.reason === "associated_deliverable"
      ? `原责任线程的关联写者成员 ${writer.handle} 仍在运行`
      : writer.reason === "unattributed_member_writer"
        ? `原责任线程被移交成员 ${writer.handle} 仍有未定归属的在途或排队写入`
        : writer.reason === "same_checkout"
          ? `原责任线程同工作目录的写者成员 ${writer.handle} 仍在运行`
          : `原责任线程的可写成员 ${writer.handle} 仍在运行且无法确认独立工作副本`;
    return {
      kind: "blocked",
      reason: "writer_active",
      current: currentProjected,
      message: writer.reason === "unattributed_member_writer"
        ? `${detail}，请先处理（取消、确认或等待完成）后再重试。`
        : `${detail}，请先中断并确认写者退出后再操作。`,
    };
  }
  return null;
}

export function createResponsibilityStore(db: SqliteDb): ResponsibilityStore {
  return {
    get: deliverableRef => withReadTx(db.$client, () => {
      const row = db.select().from(deliverableResponsibilities)
        .where(eq(deliverableResponsibilities.deliverableRef, deliverableRef)).get();
      return row ? projectResponsibility(db, row) : null;
    }),

    resolveCandidateSource: ({
      callerThreadId,
      callerKind,
      mode,
      action = "transfer",
      deliverableRef,
      explicitSourceThreadId,
      toThreadId,
      includeCandidate,
      authorizedPeerThreadIds,
    }) => withReadTx(db.$client, () => {
      const callerThread = db.select().from(threads).where(eq(threads.id, callerThreadId)).get();
      if (!callerThread || callerThread.readOnly || callerThread.parentThreadId !== null) {
        return { sourceThreadId: null, authorized: false };
      }
      const authorizedPeers = resolveEffectiveAuthorizedPeers(db, callerThread, authorizedPeerThreadIds);
      const callerScope: ResponsibilityReadScope = {
        callerThreadId,
        callerKind,
        projectId: callerThread.projectId,
        worktreeId: callerThread.worktreeId,
        authorizedPeerThreadIds: authorizedPeers,
      };
      if (deliverableRef) {
        const existing = db.select().from(deliverableResponsibilities)
          .where(eq(deliverableResponsibilities.deliverableRef, deliverableRef)).get();
        if (existing) {
          if (mode === "transfer" && (action === "complete" || action === "terminate")) {
            const authorized = existing.ownerThreadId === callerThreadId;
            return { sourceThreadId: authorized ? existing.ownerThreadId : null, authorized };
          }
          const visible = isDeliverableVisible(db, existing, callerScope, authorizedPeers);
          const userCrossWorktreeTakeover =
            mode === "transfer" &&
            callerKind === "user" &&
            toThreadId === callerThreadId &&
            existing.projectId === callerThread.projectId;
          const authorized = visible || userCrossWorktreeTakeover;
          return { sourceThreadId: authorized ? existing.ownerThreadId : null, authorized };
        }
      }
      if (explicitSourceThreadId) {
        const sourceThread = db.select().from(threads).where(eq(threads.id, explicitSourceThreadId)).get();
        if (!sourceThread || sourceThread.readOnly || sourceThread.parentThreadId !== null) {
          return { sourceThreadId: null, authorized: false };
        }
        if (sourceThread.projectId !== callerThread.projectId) {
          return { sourceThreadId: null, authorized: false };
        }
        const authorized =
          sourceThread.id === callerThreadId ||
          authorizedPeers.has(sourceThread.id) ||
          callerKind === "user";
        return { sourceThreadId: authorized ? sourceThread.id : null, authorized };
      }
      if (mode === "read" && includeCandidate === true) {
        return { sourceThreadId: callerThreadId, authorized: true };
      }
      return { sourceThreadId: null, authorized: true };
    }),

    listRelevantChildWriters: input => withReadTx(db.$client, () => classifyRelevantChildWriters(db, input)),

    read: (query: HandoffReadQuery, scope: ResponsibilityReadScope): HandoffReadResponse => withReadTx(db.$client, () => {
      const callerThread = db.select().from(threads).where(eq(threads.id, scope.callerThreadId)).get();
      if (!callerThread) throw new RuntimeError("Thread:NotFound");
      if (callerThread.readOnly || callerThread.parentThreadId !== null) {
        if (scope.callerKind === "agent") throw new RuntimeError("Thread:ReadOnly");
        return {
          responsibilities: [],
          handoffs: [],
          ...(scope.currentCandidate && { currentCandidate: scope.currentCandidate }),
          ...(scope.candidateIssue && { candidateIssue: scope.candidateIssue }),
        };
      }
      const authorizedPeers = resolveEffectiveAuthorizedPeers(db, callerThread, scope.authorizedPeerThreadIds);
      const filters = [
        query.deliverableRef ? eq(deliverableResponsibilities.deliverableRef, query.deliverableRef) : undefined,
        query.ownerThreadId ? eq(deliverableResponsibilities.ownerThreadId, query.ownerThreadId) : undefined,
        query.includeClosed ? undefined : eq(deliverableResponsibilities.status, "active"),
      ].filter((clause): clause is NonNullable<typeof clause> => clause !== undefined);

      const rows = (filters.length
        ? db.select().from(deliverableResponsibilities).where(and(...filters))
        : db.select().from(deliverableResponsibilities))
        .orderBy(desc(deliverableResponsibilities.updatedAt), deliverableResponsibilities.deliverableRef)
        .all()
        .filter(row => isDeliverableVisible(db, row, scope, authorizedPeers));

      const responsibilities = rows.map(row => projectResponsibility(db, row));
      const refs = responsibilities.map(item => item.deliverableRef);
      const handoffRows = refs.length === 0
        ? []
        : query.deliverableRef
          ? db.select().from(responsibilityHandoffs)
            .where(inArray(responsibilityHandoffs.deliverableRef, refs))
            .orderBy(desc(responsibilityHandoffs.version), desc(responsibilityHandoffs.createdAt))
            .all()
          : db.select().from(responsibilityHandoffs)
            .where(inArray(responsibilityHandoffs.deliverableRef, refs))
            .orderBy(desc(responsibilityHandoffs.createdAt), desc(responsibilityHandoffs.version))
            .all();
      const handoffs = handoffRows.map(row => projectReceipt(db, row));
      const lateDelegations = readLateDelegationEvidence(db, responsibilities, scope.callerThreadId);
      const transferTargets = callerThread.projectId === null
        ? []
        : db.select({
          threadId: threads.id,
          title: threads.title,
          updatedAt: threads.updatedAt,
        })
          .from(threads)
          .where(and(
            eq(threads.projectId, callerThread.projectId),
            ne(threads.id, callerThread.id),
            isNull(threads.parentThreadId),
            eq(threads.readOnly, false),
            isNull(threads.archivedAt),
          ))
          .orderBy(desc(threads.updatedAt), desc(threads.id))
          .limit(20)
          .all();
      return {
        responsibilities,
        handoffs,
        ...(lateDelegations.length > 0 && { lateDelegations }),
        ...(transferTargets.length > 0 && { transferTargets }),
        ...(scope.currentCandidate && { currentCandidate: scope.currentCandidate }),
        ...(scope.candidateIssue && { candidateIssue: scope.candidateIssue }),
      };
    }),

    transfer: (
      input: HandoffTransferBody,
      at: string,
      auth: ResponsibilityTransferAuth,
      preflight: ResponsibilityTransferPreflight = {},
    ): HandoffTransferResult => withWriteTx(db, tx => {
      auth.recheck?.();
      const callerThread = tx.select().from(threads).where(eq(threads.id, auth.callerThreadId)).get();
      if (!callerThread) throw new RuntimeError("Thread:NotFound");
      if (callerThread.readOnly || callerThread.parentThreadId !== null) {
        throw new RuntimeError("Thread:ReadOnly");
      }
      const authorizedPeers = resolveEffectiveAuthorizedPeers(tx, callerThread, auth.authorizedPeerThreadIds);
      const callerScope: ResponsibilityReadScope = {
        callerThreadId: auth.callerThreadId,
        callerKind: auth.callerKind,
        projectId: callerThread.projectId,
        worktreeId: callerThread.worktreeId,
        authorizedPeerThreadIds: authorizedPeers,
      };
      const visibleCurrent = (row: typeof deliverableResponsibilities.$inferSelect | undefined) =>
        row && isDeliverableVisible(tx, row, callerScope, authorizedPeers) ? projectResponsibility(tx, row) : null;

      const action: ResponsibilityTransferAction = input.action ?? "transfer";
      const existingRow = tx.select().from(deliverableResponsibilities)
        .where(eq(deliverableResponsibilities.deliverableRef, input.deliverableRef)).get();
      const effectiveToThreadId = input.toThreadId ?? existingRow?.ownerThreadId ?? input.fromThreadId ?? "";
      const payloadHash = hashTransferPayload(input, action, effectiveToThreadId, auth.operator);

      // 1. Idempotent requestKey replay check
      const priorReceipt = tx.select().from(responsibilityHandoffs)
        .where(and(
          eq(responsibilityHandoffs.deliverableRef, input.deliverableRef),
          eq(responsibilityHandoffs.requestKey, input.requestKey),
        )).get();
      if (priorReceipt) {
        const current = visibleCurrent(existingRow);
        if (priorReceipt.payloadHash !== payloadHash) {
          return {
            kind: "conflict",
            reason: "request_key_conflict",
            current,
            message: "requestKey 已用于不同内容的交接请求，拒绝覆盖。",
          };
        }
        if (
          priorReceipt.operator !== auth.operator &&
          existingRow?.ownerThreadId !== auth.callerThreadId &&
          priorReceipt.fromThreadId !== auth.callerThreadId &&
          priorReceipt.toThreadId !== auth.callerThreadId
        ) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: null,
            message: "当前调用者无权重放该交付责任的交接回执。",
          };
        }
        return {
          kind: "replayed",
          responsibility: projectResponsibility(tx, existingRow!),
          receipt: projectReceipt(tx, priorReceipt),
        };
      }

      const currentProjected = visibleCurrent(existingRow);
      const effectiveCandidate = preflight.verifiedCandidate ?? input.candidateBaseline;

      const checkPreflightBlockers = (): Extract<HandoffTransferResult, { readonly kind: "blocked" }> | null => {
        if (preflight.writerUnknown) {
          return {
            kind: "blocked",
            reason: "writer_unknown",
            current: currentProjected,
            message: preflight.writerUnknownReason ?? "原责任方写者退出状态未确认，无法正式移交交付责任。",
          };
        }
        if (preflight.candidateMissing) {
          return {
            kind: "blocked",
            reason: "candidate_missing",
            current: currentProjected,
            message: preflight.candidateMissingReason ?? "缺少可核验的候选工作副本基线，无法正式移交交付责任。",
          };
        }
        if (preflight.candidateChanged) {
          return {
            kind: "blocked",
            reason: "candidate_changed",
            current: currentProjected,
            message: preflight.candidateChangedReason ?? "候选基线已变化，请核对最新候选后重新发起交接。",
          };
        }
        return null;
      };

      // 2. Complete / Terminate path
      if (action === "complete" || action === "terminate") {
        if (!existingRow) {
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: null,
            message: "交付责任尚未登记，无法结案或终止。",
          };
        }
        if (existingRow.ownerThreadId !== auth.callerThreadId) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: currentProjected,
            message: "只有当前责任线程有权结案或终止该交付责任。",
          };
        }
        if (existingRow.status !== "active") {
          return {
            kind: "blocked",
            reason: "already_closed",
            current: currentProjected,
            message: `交付责任已处于 ${existingRow.status} 状态。`,
          };
        }
        if (input.fromThreadId !== undefined && input.fromThreadId !== null && existingRow.ownerThreadId !== input.fromThreadId) {
          return {
            kind: "conflict",
            reason: "owner_conflict",
            current: currentProjected,
            message: `当前责任方为 ${existingRow.ownerThreadId}，与请求中的 fromThreadId 不一致。`,
          };
        }
        if (existingRow.version !== input.expectedVersion) {
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: currentProjected,
            message: `交付责任版本已推进至 v${existingRow.version}，请读取最新状态后再试。`,
          };
        }
        const traceCheck = resolveTraceabilityUserInput(
          tx,
          input,
          auth,
          new Set([auth.callerThreadId, existingRow.ownerThreadId]),
        );
        if (!traceCheck.ok) {
          return {
            kind: "blocked",
            reason: "authorization_unverified",
            current: currentProjected,
            message: traceCheck.reason,
          };
        }
        const assocErr = validateTransferAssociations(tx, input, existingRow.ownerThreadId, existingRow.version, auth)
          ?? verifyAgentDelegationTargets(tx, input, action, existingRow.ownerThreadId, auth);
        if (assocErr) {
          return {
            kind: "conflict",
            reason: "association_conflict",
            current: currentProjected,
            message: assocErr,
          };
        }
        const preflightBlocked = checkPreflightBlockers();
        if (preflightBlocked) return preflightBlocked;
        const writerBlocked = checkAssociatedWritersIdle(tx, existingRow.ownerThreadId, input, auth, preflight, currentProjected);
        if (writerBlocked) return writerBlocked;

        const nextStatus = action === "complete" ? "completed" : "terminated";
        const nextVersion = existingRow.version + 1;
        const updated = tx.update(deliverableResponsibilities).set({
          status: nextStatus,
          version: nextVersion,
          updatedAt: at,
          closedAt: at,
          ...(effectiveCandidate !== undefined && { candidateBaselineJson: effectiveCandidate }),
          ...(input.evidenceRefs !== undefined && { evidenceRefsJson: [...input.evidenceRefs] }),
        }).where(and(
          eq(deliverableResponsibilities.deliverableRef, input.deliverableRef),
          eq(deliverableResponsibilities.ownerThreadId, existingRow.ownerThreadId),
          eq(deliverableResponsibilities.version, input.expectedVersion),
          eq(deliverableResponsibilities.status, "active"),
        )).returning().get();
        if (!updated) {
          const latest = tx.select().from(deliverableResponsibilities)
            .where(eq(deliverableResponsibilities.deliverableRef, input.deliverableRef)).get();
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: latest ? projectResponsibility(tx, latest) : null,
            message: "交付责任在并发写入中已更新，请读取最新状态后再试。",
          };
        }
        const receiptRow = tx.insert(responsibilityHandoffs).values({
          id: randomUUID(),
          deliverableRef: input.deliverableRef,
          version: nextVersion,
          action,
          fromThreadId: existingRow.ownerThreadId,
          toThreadId: existingRow.ownerThreadId,
          authorizationInputId: traceCheck.authorizationInputId,
          authorizationBasis: input.authorizationBasis,
          operator: auth.operator,
          candidateBaselineJson: effectiveCandidate ?? existingRow.candidateBaselineJson ?? null,
          evidenceRefsJson: input.evidenceRefs ? [...input.evidenceRefs] : existingRow.evidenceRefsJson,
          requestKey: input.requestKey,
          payloadHash,
          createdAt: at,
        }).returning().get()!;
        recordAuditMarker(tx, existingRow.ownerThreadId, {
          deliverableRef: input.deliverableRef,
          version: nextVersion,
          action,
          fromThreadId: existingRow.ownerThreadId,
          toThreadId: existingRow.ownerThreadId,
          operator: auth.operator,
          authorizationBasis: input.authorizationBasis,
        }, at);
        recordTransferAssociations(tx, input, existingRow.version, at);
        reconcileQueuedDelegationNotifications(tx, { parentThreadId: existingRow.ownerThreadId }, at);
        return {
          kind: "transferred",
          responsibility: projectResponsibility(tx, updated),
          receipt: projectReceipt(tx, receiptRow),
        };
      }

      // 3. Transfer / First Registration path
      if (!input.toThreadId) {
        return {
          kind: "blocked",
          reason: "target_not_found",
          current: currentProjected,
          message: "正式移交或登记必须指定目标接管线程 toThreadId。",
        };
      }
      const targetThread = tx.select().from(threads).where(eq(threads.id, input.toThreadId)).get();
      if (!targetThread) {
        return {
          kind: "blocked",
          reason: "target_not_found",
          current: currentProjected,
          message: `目标线程 ${input.toThreadId} 不存在。`,
        };
      }
      if (targetThread.readOnly || targetThread.parentThreadId !== null) {
        return {
          kind: "blocked",
          reason: "target_read_only",
          current: currentProjected,
          message: "托管只读子线程不能承接正式交付责任。",
        };
      }
      if (targetThread.archivedAt !== null) {
        return {
          kind: "blocked",
          reason: "target_archived",
          current: currentProjected,
          message: "目标线程已归档，恢复后才可接管交付责任。",
        };
      }

      // First registration (expectedVersion === 0)
      if (input.expectedVersion === 0) {
        if (existingRow) {
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: currentProjected,
            message: `交付物 ${input.deliverableRef} 已登记，不能重复首次登记。`,
          };
        }
        if (!input.fromThreadId) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: null,
            message: "首次正式登记或移交必须明确指定原责任线程 fromThreadId。",
          };
        }
        const fromThread = tx.select().from(threads).where(eq(threads.id, input.fromThreadId)).get();
        if (!fromThread || fromThread.readOnly || fromThread.parentThreadId !== null) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: null,
            message: `原责任线程 ${input.fromThreadId} 不存在或不可作为正式责任来源。`,
          };
        }
        if (fromThread.projectId !== targetThread.projectId) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: null,
            message: "原责任线程与目标接管线程不属于同一项目，拒绝跨项目移交。",
          };
        }
        const authorizedFirstParty =
          auth.callerThreadId === fromThread.id ||
          (auth.callerThreadId === targetThread.id &&
            (auth.callerKind === "user" || fromThread.id === targetThread.id || authorizedPeers.has(fromThread.id)));
        if (!authorizedFirstParty) {
          return {
            kind: "blocked",
            reason: "unauthorized_owner",
            current: null,
            message: "当前调用者无权对原责任线程的该交付物发起首次登记或接管。",
          };
        }
        const traceCheck = resolveTraceabilityUserInput(
          tx,
          input,
          auth,
          new Set([auth.callerThreadId, fromThread.id, targetThread.id]),
        );
        if (!traceCheck.ok) {
          return {
            kind: "blocked",
            reason: "authorization_unverified",
            current: null,
            message: traceCheck.reason,
          };
        }
        const assocErr = validateTransferAssociations(tx, input, fromThread.id, 1, auth)
          ?? verifyAgentDelegationTargets(tx, input, "transfer", fromThread.id, auth);
        if (assocErr) {
          return {
            kind: "conflict",
            reason: "association_conflict",
            current: null,
            message: assocErr,
          };
        }
        const preflightBlocked = checkPreflightBlockers();
        if (preflightBlocked) return preflightBlocked;
        if (fromThread.id !== targetThread.id) {
          const writerBlocked = checkAssociatedWritersIdle(tx, fromThread.id, input, auth, preflight, null);
          if (writerBlocked) return writerBlocked;
        }

        const inserted = tx.insert(deliverableResponsibilities).values({
          deliverableRef: input.deliverableRef,
          projectId: targetThread.projectId,
          title: input.title ?? null,
          scopeBoundary: input.scopeBoundary ?? null,
          ownerThreadId: input.toThreadId,
          version: 1,
          status: "active",
          candidateBaselineJson: effectiveCandidate ?? null,
          evidenceRefsJson: input.evidenceRefs ? [...input.evidenceRefs] : [],
          createdAt: at,
          updatedAt: at,
          closedAt: null,
        }).onConflictDoNothing({ target: deliverableResponsibilities.deliverableRef }).returning().get();

        if (!inserted) {
          const latest = tx.select().from(deliverableResponsibilities)
            .where(eq(deliverableResponsibilities.deliverableRef, input.deliverableRef)).get();
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: visibleCurrent(latest),
            message: "并发首次登记冲突，请读取最新责任方状态。",
          };
        }
        const receiptRow = tx.insert(responsibilityHandoffs).values({
          id: randomUUID(),
          deliverableRef: input.deliverableRef,
          version: 1,
          action: "transfer",
          fromThreadId: fromThread.id,
          toThreadId: input.toThreadId,
          authorizationInputId: traceCheck.authorizationInputId,
          authorizationBasis: input.authorizationBasis,
          operator: auth.operator,
          candidateBaselineJson: effectiveCandidate ?? null,
          evidenceRefsJson: input.evidenceRefs ? [...input.evidenceRefs] : [],
          requestKey: input.requestKey,
          payloadHash,
          createdAt: at,
        }).returning().get()!;
        const marker = {
          deliverableRef: input.deliverableRef,
          version: 1,
          action: "transfer" as const,
          fromThreadId: fromThread.id,
          toThreadId: input.toThreadId,
          operator: auth.operator,
          authorizationBasis: input.authorizationBasis,
        };
        recordAuditMarker(tx, input.toThreadId, marker, at);
        if (fromThread.id !== input.toThreadId) {
          recordAuditMarker(tx, fromThread.id, marker, at);
        }
        recordTransferAssociations(tx, input, 1, at);
        if (fromThread.id !== input.toThreadId) {
          reconcileQueuedDelegationNotifications(tx, { parentThreadId: fromThread.id }, at);
        }
        return {
          kind: "transferred",
          responsibility: projectResponsibility(tx, inserted),
          receipt: projectReceipt(tx, receiptRow),
        };
      }

      // Versioned transfer (expectedVersion >= 1)
      if (!existingRow) {
        return {
          kind: "conflict",
          reason: "version_conflict",
          current: null,
          message: `交付物 ${input.deliverableRef} 尚未登记，不能使用 expectedVersion=${input.expectedVersion} 移交。`,
        };
      }
      const isCallerOwner = auth.callerThreadId === existingRow.ownerThreadId;
      const isCallerAuthorizedTarget =
        auth.callerThreadId === targetThread.id &&
        targetThread.projectId === existingRow.projectId &&
        (auth.callerKind === "user" ||
          authorizedPeers.has(existingRow.ownerThreadId) ||
          isHistoricalParticipant(tx, existingRow.deliverableRef, auth.callerThreadId));
      if (!isCallerOwner && !isCallerAuthorizedTarget) {
        return {
          kind: "blocked",
          reason: "unauthorized_owner",
          current: currentProjected,
          message: "当前调用者既非原责任方，也未获授权作为目标线程接管该交付物。",
        };
      }
      if (targetThread.projectId !== existingRow.projectId) {
        return {
          kind: "blocked",
          reason: "unauthorized_owner",
          current: currentProjected,
          message: "目标接管线程与当前交付责任不属于同一项目，拒绝跨项目移交。",
        };
      }
      if (existingRow.status !== "active") {
        return {
          kind: "blocked",
          reason: "already_closed",
          current: currentProjected,
          message: `交付责任已处于 ${existingRow.status} 状态，不可继续移交。`,
        };
      }
      if (input.fromThreadId !== undefined && input.fromThreadId !== null && existingRow.ownerThreadId !== input.fromThreadId) {
        return {
          kind: "conflict",
          reason: "owner_conflict",
          current: currentProjected,
          message: `当前责任方为 ${existingRow.ownerThreadId}，与请求中的 fromThreadId 不一致。`,
        };
      }
      if (existingRow.version !== input.expectedVersion) {
        return {
          kind: "conflict",
          reason: "version_conflict",
          current: currentProjected,
          message: `交付责任版本已推进至 v${existingRow.version}，请读取最新状态后再移交。`,
        };
      }
      const traceCheck = resolveTraceabilityUserInput(
        tx,
        input,
        auth,
        new Set([auth.callerThreadId, existingRow.ownerThreadId, targetThread.id]),
      );
      if (!traceCheck.ok) {
        return {
          kind: "blocked",
          reason: "authorization_unverified",
          current: currentProjected,
          message: traceCheck.reason,
        };
      }
      const assocErr = validateTransferAssociations(tx, input, existingRow.ownerThreadId, existingRow.version, auth)
        ?? verifyAgentDelegationTargets(tx, input, "transfer", existingRow.ownerThreadId, auth);
      if (assocErr) {
        return {
          kind: "conflict",
          reason: "association_conflict",
          current: currentProjected,
          message: assocErr,
        };
      }
      const preflightBlocked = checkPreflightBlockers();
      if (preflightBlocked) return preflightBlocked;
      if (existingRow.ownerThreadId !== targetThread.id) {
        const writerBlocked = checkAssociatedWritersIdle(tx, existingRow.ownerThreadId, input, auth, preflight, currentProjected);
        if (writerBlocked) return writerBlocked;
      }

      const nextVersion = existingRow.version + 1;
      const updated = tx.update(deliverableResponsibilities).set({
        ownerThreadId: input.toThreadId,
        projectId: targetThread.projectId,
        version: nextVersion,
        updatedAt: at,
        ...(input.title !== undefined && { title: input.title }),
        ...(input.scopeBoundary !== undefined && { scopeBoundary: input.scopeBoundary }),
        ...(effectiveCandidate !== undefined && { candidateBaselineJson: effectiveCandidate }),
        ...(input.evidenceRefs !== undefined && { evidenceRefsJson: [...input.evidenceRefs] }),
      }).where(and(
        eq(deliverableResponsibilities.deliverableRef, input.deliverableRef),
        eq(deliverableResponsibilities.ownerThreadId, existingRow.ownerThreadId),
        eq(deliverableResponsibilities.version, input.expectedVersion),
        eq(deliverableResponsibilities.status, "active"),
      )).returning().get();

      if (!updated) {
        const latest = tx.select().from(deliverableResponsibilities)
          .where(eq(deliverableResponsibilities.deliverableRef, input.deliverableRef)).get();
        return {
          kind: "conflict",
          reason: "version_conflict",
          current: visibleCurrent(latest),
          message: "交付责任并发移交冲突，请读取最新责任方。",
        };
      }
      const receiptRow = tx.insert(responsibilityHandoffs).values({
        id: randomUUID(),
        deliverableRef: input.deliverableRef,
        version: nextVersion,
        action: "transfer",
        fromThreadId: existingRow.ownerThreadId,
        toThreadId: input.toThreadId,
        authorizationInputId: traceCheck.authorizationInputId,
        authorizationBasis: input.authorizationBasis,
        operator: auth.operator,
        candidateBaselineJson: effectiveCandidate ?? existingRow.candidateBaselineJson ?? null,
        evidenceRefsJson: input.evidenceRefs ? [...input.evidenceRefs] : existingRow.evidenceRefsJson,
        requestKey: input.requestKey,
        payloadHash,
        createdAt: at,
      }).returning().get()!;
      const marker = {
        deliverableRef: input.deliverableRef,
        version: nextVersion,
        action: "transfer" as const,
        fromThreadId: existingRow.ownerThreadId,
        toThreadId: input.toThreadId,
        operator: auth.operator,
        authorizationBasis: input.authorizationBasis,
      };
      recordAuditMarker(tx, input.toThreadId, marker, at);
      if (existingRow.ownerThreadId !== input.toThreadId) {
        recordAuditMarker(tx, existingRow.ownerThreadId, marker, at);
      }
      recordTransferAssociations(tx, input, existingRow.version, at);
      if (existingRow.ownerThreadId !== input.toThreadId) {
        reconcileQueuedDelegationNotifications(tx, { parentThreadId: existingRow.ownerThreadId }, at);
      }
      return {
        kind: "transferred",
        responsibility: projectResponsibility(tx, updated),
        receipt: projectReceipt(tx, receiptRow),
      };
    }),
  };
}
