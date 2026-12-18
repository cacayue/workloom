import { eq, and, sql } from "drizzle-orm";
import type { ThreadBinding, SendCommandInput } from "@workloom/contracts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import type { SqliteDb } from "../sqlite.ts";
import { threads, threadInputs, runs } from "./schema.ts";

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
 * Natural handoff authorization check: true only when targetId has at least one non-cancelled
 * input under the same project/worktree binding that explicitly references sourceId, and sourceId
 * still exists in the same project/worktree scope (even if offline, settled, or archived).
 */
export function hasAuthorizedReference(db: SqliteDb, targetId: string, sourceId: string, target: ThreadBinding): boolean {
  if (targetId === sourceId) return false;
  if (!referenceSource(db, sourceId, target)) return false;
  const rows = db.select({ refs: threadInputs.referencesJson, binding: threadInputs.expectedBindingJson, status: threadInputs.status })
    .from(threadInputs).where(eq(threadInputs.threadId, targetId)).all();
  return rows.some(row =>
    row.status !== "cancelled" &&
    row.binding?.projectId === target.projectId &&
    row.binding.worktreeId === target.worktreeId &&
    !!row.refs?.some(ref => ref.threadId === sourceId));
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
