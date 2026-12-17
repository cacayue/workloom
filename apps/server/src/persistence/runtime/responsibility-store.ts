import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type {
  DeliverableResponsibility,
  HandoffReadQuery,
  HandoffReadResponse,
  HandoffTransferBody,
  HandoffTransferResult,
  LateDelegationEvidence,
  ResponsibilityHandoffReceipt,
  ResponsibilityTransferAction,
} from "@workloom/contracts";
import type { ResponsibilityStore, ResponsibilityTransferPreflight } from "../../shared/ports/responsibility.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { withReadTx, withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import {
  delegationAuditEvents,
  delegations,
  deliverableAssociations,
  deliverableResponsibilities,
  responsibilityHandoffs,
  threads,
} from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { readActiveRun } from "./thread-read-store.ts";

function hashTransferPayload(input: HandoffTransferBody, action: ResponsibilityTransferAction, toThreadId: string): string {
  return createHash("sha256").update(JSON.stringify({
    deliverableRef: input.deliverableRef,
    action,
    fromThreadId: input.fromThreadId ?? null,
    toThreadId,
    expectedVersion: input.expectedVersion,
    authorizationBasis: input.authorizationBasis,
    operator: input.operator,
    title: input.title ?? null,
    scopeBoundary: input.scopeBoundary ?? null,
    candidateBaseline: input.candidateBaseline ?? null,
    evidenceRefs: input.evidenceRefs ?? [],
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
    const staleForCurrentOwner =
      row.parentThreadId !== owner.ownerThreadId ||
      deliverableVersion !== owner.version ||
      owner.status !== "active";
    if (!staleForCurrentOwner) continue;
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
      ...(row.resultBody !== null && { resultBody: row.resultBody }),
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

export function readEntityAssociation(
  db: SqliteDb,
  entityKind: "input" | "delegation",
  entityId: string,
) {
  return db.select().from(deliverableAssociations)
    .where(and(eq(deliverableAssociations.entityKind, entityKind), eq(deliverableAssociations.entityId, entityId)))
    .get() ?? null;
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
      throw new RuntimeError("Runtime:PolicyNotAllowed", `当前线程未持有交付物 ${deliverableRef} 的有效写入责任。`);
    }
    version = resp.version;
  }
  tx.insert(deliverableAssociations).values({
    entityKind,
    entityId,
    deliverableRef,
    deliverableVersion: version,
    createdAt: at,
  }).onConflictDoNothing({ target: [deliverableAssociations.entityKind, deliverableAssociations.entityId] }).run();
}

export function checkEntityResponsibilityStale(
  db: SqliteDb,
  entityKind: "input" | "delegation",
  entityId: string,
  ownerThreadId: string,
): StaleResponsibilityCheck {
  const assoc = readEntityAssociation(db, entityKind, entityId);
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

function recordTransferAssociations(
  tx: WriteTxDb,
  input: HandoffTransferBody,
  priorVersion: number,
  at: string,
) {
  for (const delegationId of input.associatedDelegationIds ?? []) {
    tx.insert(deliverableAssociations).values({
      entityKind: "delegation",
      entityId: delegationId,
      deliverableRef: input.deliverableRef,
      deliverableVersion: priorVersion,
      createdAt: at,
    }).onConflictDoNothing({ target: [deliverableAssociations.entityKind, deliverableAssociations.entityId] }).run();
  }
  for (const inputId of input.associatedInputIds ?? []) {
    tx.insert(deliverableAssociations).values({
      entityKind: "input",
      entityId: inputId,
      deliverableRef: input.deliverableRef,
      deliverableVersion: priorVersion,
      createdAt: at,
    }).onConflictDoNothing({ target: [deliverableAssociations.entityKind, deliverableAssociations.entityId] }).run();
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

export function createResponsibilityStore(db: SqliteDb): ResponsibilityStore {
  return {
    get: deliverableRef => withReadTx(db.$client, () => {
      const row = db.select().from(deliverableResponsibilities)
        .where(eq(deliverableResponsibilities.deliverableRef, deliverableRef)).get();
      return row ? projectResponsibility(db, row) : null;
    }),

    read: (query: HandoffReadQuery): HandoffReadResponse => withReadTx(db.$client, () => {
      const filters = [
        query.deliverableRef ? eq(deliverableResponsibilities.deliverableRef, query.deliverableRef) : undefined,
        query.ownerThreadId ? eq(deliverableResponsibilities.ownerThreadId, query.ownerThreadId) : undefined,
        query.includeClosed ? undefined : eq(deliverableResponsibilities.status, "active"),
      ].filter((clause): clause is NonNullable<typeof clause> => clause !== undefined);

      const rows = (filters.length
        ? db.select().from(deliverableResponsibilities).where(and(...filters))
        : db.select().from(deliverableResponsibilities))
        .orderBy(desc(deliverableResponsibilities.updatedAt), deliverableResponsibilities.deliverableRef)
        .all();

      const responsibilities = rows.map(row => projectResponsibility(db, row));
      const refs = responsibilities.map(item => item.deliverableRef);
      const handoffRows = query.deliverableRef
        ? db.select().from(responsibilityHandoffs)
          .where(eq(responsibilityHandoffs.deliverableRef, query.deliverableRef))
          .orderBy(desc(responsibilityHandoffs.version), desc(responsibilityHandoffs.createdAt))
          .all()
        : refs.length
          ? db.select().from(responsibilityHandoffs)
            .where(inArray(responsibilityHandoffs.deliverableRef, refs))
            .orderBy(desc(responsibilityHandoffs.createdAt), desc(responsibilityHandoffs.version))
            .all()
          : [];
      const handoffs = handoffRows.map(row => projectReceipt(db, row));
      const lateDelegations = readLateDelegationEvidence(db, responsibilities);
      return {
        responsibilities,
        handoffs,
        ...(lateDelegations.length > 0 && { lateDelegations }),
      };
    }),

    transfer: (
      input: HandoffTransferBody,
      at: string,
      preflight: ResponsibilityTransferPreflight = {},
    ): HandoffTransferResult => withWriteTx(db, tx => {
      const action: ResponsibilityTransferAction = input.action ?? "transfer";
      const existingRow = tx.select().from(deliverableResponsibilities)
        .where(eq(deliverableResponsibilities.deliverableRef, input.deliverableRef)).get();
      const effectiveToThreadId = input.toThreadId ?? existingRow?.ownerThreadId ?? input.fromThreadId ?? "";
      const payloadHash = hashTransferPayload(input, action, effectiveToThreadId);

      // 1. Idempotent requestKey replay check
      const priorReceipt = tx.select().from(responsibilityHandoffs)
        .where(and(
          eq(responsibilityHandoffs.deliverableRef, input.deliverableRef),
          eq(responsibilityHandoffs.requestKey, input.requestKey),
        )).get();
      if (priorReceipt) {
        const current = existingRow ? projectResponsibility(tx, existingRow) : null;
        if (priorReceipt.payloadHash !== payloadHash) {
          return {
            kind: "conflict",
            reason: "request_key_conflict",
            current,
            message: "requestKey 已用于不同内容的交接请求，拒绝覆盖。",
          };
        }
        return {
          kind: "replayed",
          responsibility: current!,
          receipt: projectReceipt(tx, priorReceipt),
        };
      }

      const currentProjected = existingRow ? projectResponsibility(tx, existingRow) : null;

      // 2. Live preflight blockers
      if (preflight.writerUnknown) {
        return {
          kind: "blocked",
          reason: "writer_unknown",
          current: currentProjected,
          message: preflight.writerUnknownReason ?? "原责任方写者退出状态未确认，无法正式移交交付责任。",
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

      // 3. Complete / Terminate path
      if (action === "complete" || action === "terminate") {
        if (!existingRow) {
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: null,
            message: "交付责任尚未登记，无法结案或终止。",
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
        const nextStatus = action === "complete" ? "completed" : "terminated";
        const nextVersion = existingRow.version + 1;
        const updated = tx.update(deliverableResponsibilities).set({
          status: nextStatus,
          version: nextVersion,
          updatedAt: at,
          closedAt: at,
          ...(input.candidateBaseline !== undefined && { candidateBaselineJson: input.candidateBaseline }),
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
          authorizationBasis: input.authorizationBasis,
          operator: input.operator,
          candidateBaselineJson: input.candidateBaseline ?? existingRow.candidateBaselineJson ?? null,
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
          operator: input.operator,
          authorizationBasis: input.authorizationBasis,
        }, at);
        return {
          kind: "transferred",
          responsibility: projectResponsibility(tx, updated),
          receipt: projectReceipt(tx, receiptRow),
        };
      }

      // 4. Transfer / First Registration path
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
      if (targetThread.readOnly) {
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

      const checkFromWriterIdle = (fromId: string | null | undefined) => {
        if (!fromId || fromId === input.toThreadId) return null;
        if (readActiveRun(tx, fromId)) {
          return {
            kind: "blocked" as const,
            reason: "writer_active" as const,
            current: currentProjected,
            message: `原责任线程 ${fromId} 仍有活动运行，请先中断或等待写者退出后再正式接管。`,
          };
        }
        return null;
      };

      // First registration (expectedVersion === 0)
      if (input.expectedVersion === 0) {
        if (existingRow) {
          return {
            kind: "conflict",
            reason: "version_conflict",
            current: currentProjected,
            message: `交付物 ${input.deliverableRef} 已由 ${existingRow.ownerThreadId} 登记（v${existingRow.version}），不能重复首次登记。`,
          };
        }
        const blocked = checkFromWriterIdle(input.fromThreadId);
        if (blocked) return blocked;

        const inserted = tx.insert(deliverableResponsibilities).values({
          deliverableRef: input.deliverableRef,
          projectId: targetThread.projectId,
          title: input.title ?? null,
          scopeBoundary: input.scopeBoundary ?? null,
          ownerThreadId: input.toThreadId,
          version: 1,
          status: "active",
          candidateBaselineJson: input.candidateBaseline ?? null,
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
            current: latest ? projectResponsibility(tx, latest) : null,
            message: "并发首次登记冲突，请读取最新责任方状态。",
          };
        }
        const receiptRow = tx.insert(responsibilityHandoffs).values({
          id: randomUUID(),
          deliverableRef: input.deliverableRef,
          version: 1,
          action: "transfer",
          fromThreadId: input.fromThreadId ?? null,
          toThreadId: input.toThreadId,
          authorizationBasis: input.authorizationBasis,
          operator: input.operator,
          candidateBaselineJson: input.candidateBaseline ?? null,
          evidenceRefsJson: input.evidenceRefs ? [...input.evidenceRefs] : [],
          requestKey: input.requestKey,
          payloadHash,
          createdAt: at,
        }).returning().get()!;
        const marker = {
          deliverableRef: input.deliverableRef,
          version: 1,
          action: "transfer" as const,
          fromThreadId: input.fromThreadId ?? null,
          toThreadId: input.toThreadId,
          operator: input.operator,
          authorizationBasis: input.authorizationBasis,
        };
        recordAuditMarker(tx, input.toThreadId, marker, at);
        if (input.fromThreadId && input.fromThreadId !== input.toThreadId) {
          recordAuditMarker(tx, input.fromThreadId, marker, at);
        }
        recordTransferAssociations(tx, input, 1, at);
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
      const blocked = checkFromWriterIdle(existingRow.ownerThreadId);
      if (blocked) return blocked;

      const nextVersion = existingRow.version + 1;
      const updated = tx.update(deliverableResponsibilities).set({
        ownerThreadId: input.toThreadId,
        projectId: targetThread.projectId,
        version: nextVersion,
        updatedAt: at,
        ...(input.title !== undefined && { title: input.title }),
        ...(input.scopeBoundary !== undefined && { scopeBoundary: input.scopeBoundary }),
        ...(input.candidateBaseline !== undefined && { candidateBaselineJson: input.candidateBaseline }),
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
        authorizationBasis: input.authorizationBasis,
        operator: input.operator,
        candidateBaselineJson: input.candidateBaseline ?? existingRow.candidateBaselineJson ?? null,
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
        operator: input.operator,
        authorizationBasis: input.authorizationBasis,
      };
      recordAuditMarker(tx, input.toThreadId, marker, at);
      if (existingRow.ownerThreadId !== input.toThreadId) {
        recordAuditMarker(tx, existingRow.ownerThreadId, marker, at);
      }
      recordTransferAssociations(tx, input, existingRow.version, at);
      return {
        kind: "transferred",
        responsibility: projectResponsibility(tx, updated),
        receipt: projectReceipt(tx, receiptRow),
      };
    }),
  };
}
