import { eq, and, inArray, sql } from "drizzle-orm";
import type { SendCommandInput } from "@workloom/contracts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { SqliteDb } from "../sqlite.ts";
import { conversationDeletions, projects, threads, threadEvents, threadInputs } from "./schema.ts";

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

// A grant connects two thread IDs. Checkout bindings govern execution, not history.
export function referenceSource(db: SqliteDb, sourceId: string) {
  if (db.select().from(conversationDeletions).where(eq(conversationDeletions.threadId, sourceId)).get()) return null;
  return db.select({ projectName: projects.name, title: threads.title, archivedAt: threads.archivedAt, settledAt: threads.settledAt,
    projectId: threads.projectId, worktreeId: threads.worktreeId })
    .from(threads).leftJoin(projects, eq(threads.projectId, projects.id)).where(eq(threads.id, sourceId)).get() ?? null;
}

export function checkReferences(db: SqliteDb, command: Pick<SendCommandInput, "threadId" | "references">) {
  for (const { threadId } of command.references ?? []) {
    if (threadId === command.threadId || !referenceSource(db, threadId)) throw new RuntimeError("Thread:NotFound", threadId);
  }
}

export function hasReference(db: SqliteDb, targetId: string, inputId: string, sourceId: string) {
  const row = db.select({ refs: threadInputs.referencesJson, status: threadInputs.status })
    .from(threadInputs).where(and(eq(threadInputs.threadId, targetId), eq(threadInputs.id, inputId))).get();
  return row?.status !== "cancelled" && !!row?.refs?.some(ref => ref.threadId === sourceId);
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
  specificInputId?: string,
): AuthorizedReferenceCutoff | null {
  if (targetId === sourceId) return null;
  const source = referenceSource(db, sourceId);
  if (!source) return null;

  const rows = db.select({
    id: threadInputs.id,
    refs: threadInputs.referencesJson,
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
