import { eq, and, inArray, sql } from "drizzle-orm";
import type { ThreadBinding, SendCommandInput } from "@workloom/contracts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { SqliteDb } from "../sqlite.ts";
import { threads, threadEvents, threadInputs, runs } from "./schema.ts";

export interface AuthorizedReferenceCutoff {
  readonly maxEventRowId: number;
  readonly source: {
    readonly title: string;
    readonly archivedAt: string | null;
    readonly settledAt: string | null;
    readonly projectId: string | null;
    readonly worktreeId: string | null;
  };
}

// A rebound source can still have native history from another checkout.
export function referenceSource(db: SqliteDb, sourceId: string, target: ThreadBinding) {
  const source = db.select({ title: threads.title, archivedAt: threads.archivedAt, settledAt: threads.settledAt,
    projectId: threads.projectId, worktreeId: threads.worktreeId, readOnly: threads.readOnly, parentThreadId: threads.parentThreadId })
    .from(threads).where(eq(threads.id, sourceId)).get();
  if (!source || source.readOnly || source.parentThreadId !== null || source.projectId !== target.projectId || source.worktreeId !== target.worktreeId) return null;
  const other = db.select({ id: runs.id }).from(runs).where(and(eq(runs.threadId, sourceId),
    sql`(json_extract(${runs.firstContextJson}, '$.projectId') IS NOT ${target.projectId}
      OR json_extract(${runs.firstContextJson}, '$.worktreeId') IS NOT ${target.worktreeId})`)).get();
  return other ? null : { title: source.title, archivedAt: source.archivedAt, settledAt: source.settledAt, projectId: source.projectId, worktreeId: source.worktreeId };
}

export function checkReferences(db: SqliteDb, command: Pick<SendCommandInput, "threadId" | "references">, target: ThreadBinding) {
  for (const { threadId } of command.references ?? []) {
    if (threadId === command.threadId || !referenceSource(db, threadId, target)) throw new RuntimeError("Thread:NotFound", threadId);
  }
}

export function hasReference(db: SqliteDb, targetId: string, inputId: string, sourceId: string, target: ThreadBinding) {
  const row = db.select({ refs: threadInputs.referencesJson, binding: threadInputs.expectedBindingJson, status: threadInputs.status })
    .from(threadInputs).where(and(eq(threadInputs.threadId, targetId), eq(threadInputs.id, inputId))).get();
  return row?.status !== "cancelled" && row?.binding?.projectId === target.projectId &&
    row.binding.worktreeId === target.worktreeId && !!row.refs?.some(ref => ref.threadId === sourceId);
}

/**
 * Computes the strict ledger event rowid cutoff through which targetId is authorized to read
 * sourceId. Prevents future messages created in sourceId AFTER the reference was granted from
 * leaking into targetId. If specificInputId is given, bounds to that single input's grant point.
 */
export function authorizedReferenceCutoff(
  db: SqliteDb,
  targetId: string,
  sourceId: string,
  target: ThreadBinding,
  specificInputId?: string,
): AuthorizedReferenceCutoff | null {
  if (targetId === sourceId) return null;
  const source = referenceSource(db, sourceId, target);
  if (!source) return null;

  const rows = db.select({
    id: threadInputs.id,
    refs: threadInputs.referencesJson,
    binding: threadInputs.expectedBindingJson,
    status: threadInputs.status,
    createdAt: threadInputs.createdAt,
    updatedAt: threadInputs.updatedAt,
    lastPreflightError: threadInputs.lastPreflightErrorJson,
  })
    .from(threadInputs)
    .where(and(
      eq(threadInputs.threadId, targetId),
      ...(specificInputId ? [eq(threadInputs.id, specificInputId)] : []),
    ))
    .all();

  const matching = rows.filter(row =>
    row.status !== "cancelled" &&
    row.binding?.projectId === target.projectId &&
    row.binding.worktreeId === target.worktreeId &&
    !!row.refs?.some(ref => ref.threadId === sourceId),
  );
  if (!matching.length) return null;

  const matchingIds = matching.map(row => row.id);
  const eventInput = sql<string>`json_extract(${threadEvents.payloadJson}, '$.input.id')`;
  const eventRowId = sql<number>`${threadEvents}.rowid`;
  const eventRows = db.select({
    id: eventInput,
    firstRowId: sql<number>`min(${eventRowId})`.mapWith(Number),
    queuedMaxRowId: sql<number | null>`max(case when json_extract(${threadEvents.payloadJson}, '$.input.status') = 'queued' then ${eventRowId} end)`.mapWith(Number),
  })
    .from(threadEvents)
    .where(and(
      eq(threadEvents.threadId, targetId),
      eq(threadEvents.eventType, "inputUpdated"),
      inArray(eventInput, matchingIds),
    ))
    .groupBy(eventInput)
    .all();

  const byId = new Map(eventRows.map(row => [row.id, row]));
  let maxEventRowId = 0;
  for (const row of matching) {
    const events = byId.get(row.id);
    if (!events) continue;
    // Use the creation event rowid by default; only advance to the latest queued edit event
    // when the queued input was edited without a preflight failure. Dispatching later never advances cutoff.
    const editedWhileQueued = row.updatedAt > row.createdAt && row.lastPreflightError === null;
    const grantRowId = editedWhileQueued && events.queuedMaxRowId !== null
      ? events.queuedMaxRowId
      : events.firstRowId;
    if (grantRowId > maxEventRowId) maxEventRowId = grantRowId;
  }
  if (maxEventRowId <= 0) return null;
  return { maxEventRowId, source };
}

/**
 * Natural handoff authorization check: true only when targetId has at least one non-cancelled
 * input under the same project/worktree binding that explicitly references sourceId, and sourceId
 * still exists in the same project/worktree scope (even if offline, settled, or archived).
 */
export function hasAuthorizedReference(db: SqliteDb, targetId: string, sourceId: string, target: ThreadBinding): boolean {
  return authorizedReferenceCutoff(db, targetId, sourceId, target) !== null;
}

export function listAuthorizedReferenceIds(db: SqliteDb, targetId: string, target: ThreadBinding): ReadonlySet<string> {
  const rows = db.select({ refs: threadInputs.referencesJson, binding: threadInputs.expectedBindingJson, status: threadInputs.status })
    .from(threadInputs).where(eq(threadInputs.threadId, targetId)).all();
  const candidates = new Set<string>();
  for (const row of rows) {
    if (row.status === "cancelled") continue;
    if (row.binding?.projectId !== target.projectId || row.binding.worktreeId !== target.worktreeId) continue;
    for (const ref of row.refs ?? []) {
      if (ref.threadId !== targetId) candidates.add(ref.threadId);
    }
  }
  const authorized = new Set<string>();
  for (const sourceId of candidates) {
    if (referenceSource(db, sourceId, target)) authorized.add(sourceId);
  }
  return authorized;
}
