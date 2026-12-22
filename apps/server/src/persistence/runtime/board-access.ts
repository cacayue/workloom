import type { BoardBlock, BoardWrite } from "@workloom/contracts";
import { and, desc, eq, inArray, isNull, min, sql } from "drizzle-orm";
import { BoardError, type BoardCaller } from "../../shared/ports/working-board.ts";
import { DELEGATION_ACTIVE_STATUSES } from "../../shared/ports/delegations.ts";
import type { SqliteDb } from "../sqlite.ts";
import { activeCaller } from "./delegation-store.ts";
import { delegations, threadEvents, threadInputs, threads } from "./schema.ts";

export interface BoardScope {
  rootId: string;
  viewer: string;
  members: Set<string>;
}

export function boardScope(db: SqliteDb, viewer: string): BoardScope | null {
  const current = db.select().from(threads).where(eq(threads.id, viewer)).get();
  if (!current || current.archivedAt) return null;
  const root = current.parentThreadId === null ? current :
    db.select().from(threads).where(eq(threads.id, current.parentThreadId)).get();
  if (!root || root.readOnly || root.parentThreadId !== null || root.archivedAt) return null;
  const members = new Set<string>();
  if (root.collaborationEnabled) {
    const children = db.selectDistinct({ id: threads.id }).from(threads)
      .innerJoin(delegations, eq(delegations.childThreadId, threads.id))
      .where(and(eq(threads.parentThreadId, root.id), eq(delegations.parentThreadId, root.id),
        eq(threads.readOnly, true), isNull(threads.archivedAt), eq(delegations.depth, 1))).all();
    for (const child of children) members.add(child.id);
  }
  if (root.id !== viewer && !members.has(viewer)) return null;
  return { rootId: root.id, viewer, members };
}

export function authorizeBoard(db: SqliteDb, caller: BoardCaller) {
  const { threadId, instanceId, providerSessionId } = caller;
  const active = activeCaller(db, threadId, providerSessionId, instanceId);
  const scope = boardScope(db, threadId);
  if (!scope || !active || active.context.selection.instanceId !== instanceId)
    throw new BoardError("caller_not_authorized");
  if (scope.rootId !== threadId) {
    const binding = db.select({ id: delegations.id }).from(delegations).where(and(
      eq(delegations.parentThreadId, scope.rootId), eq(delegations.childThreadId, threadId),
      eq(delegations.boundRunId, active.runId), eq(delegations.boundAttemptId, active.attemptId),
      isNull(delegations.cancelRequestedAt), inArray(delegations.status, [...DELEGATION_ACTIVE_STATUSES]),
    )).get();
    if (!binding) throw new BoardError("caller_not_authorized");
  }
  return { ...scope, runId: active.runId, attemptId: active.attemptId, inputId: active.inputId };
}

export function visible(scope: BoardScope, block: BoardBlock) {
  return scope.viewer === scope.rootId || block.visibility === "shared" ||
    (block.visibility === "members" && block.memberThreadIds?.includes(scope.viewer) === true);
}

export function mayReadSource(scope: BoardScope, id: string) {
  return id === scope.viewer || (scope.viewer === scope.rootId && scope.members.has(id));
}

// F1 acceptance anchors come from the input ledger, never from caller-provided event numbers.
const eventInputId = sql<string>`json_extract(${threadEvents.payloadJson}, '$.input.id')`;

// A steer can advance the user's instructions without changing the Run's first input.
export function latestUserInput(db: SqliteDb, threadId: string) {
  return db.select({ threadId: threadInputs.threadId, inputId: threadInputs.id }).from(threadInputs)
    .innerJoin(threadEvents, and(eq(threadEvents.threadId, threadInputs.threadId),
      eq(threadEvents.eventType, "inputUpdated"), eq(eventInputId, threadInputs.id)))
    .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.sourceKind, "user"), eq(threadInputs.status, "dispatched")))
    .groupBy(threadInputs.id).orderBy(desc(min(threadEvents.seq))).limit(1).get();
}

export function locate(db: SqliteDb, scope: BoardScope, positions: BoardWrite["sources"], decision = false) {
  return (positions ?? []).map(({ threadId, inputId }) => {
    if (!mayReadSource(scope, threadId)) throw new BoardError("caller_not_authorized");
    const input = db.select({ kind: threadInputs.sourceKind, status: threadInputs.status }).from(threadInputs)
      .where(and(eq(threadInputs.threadId, threadId), eq(threadInputs.id, inputId))).get();
    if (!input || input.status !== "dispatched" || (decision && (threadId !== scope.rootId || input.kind !== "user")))
      throw new BoardError("invalid_arguments");
    const acceptedSeq = db.select({ seq: min(threadEvents.seq) }).from(threadEvents).where(and(
      eq(threadEvents.threadId, threadId), eq(threadEvents.eventType, "inputUpdated"),
      eq(eventInputId, inputId),
    )).get()?.seq;
    if (!acceptedSeq) throw new BoardError("invalid_arguments");
    return { threadId, inputId, acceptedSeq };
  });
}
