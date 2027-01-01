import { removeDerivedRecords } from "./remove-derived-records.ts";
import { blockDeletedImports } from "./import-store.ts";
import { rememberDeletion } from "./deletion-evidence.ts";
import { createConversationStore } from "./conversation-store.ts";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { ACTIVE_RUN_STATUSES, isRuntimeModeAbove, type FirstExecutionContext, type ThreadBinding } from "@workloom/contracts";
import type { MemberFollowUpAuthority } from "../../shared/ports/delegations.ts";
import type { WorkspaceStore } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { forkIntents, attempts, conversationDeletions, commandReceipts, delegationAuditEvents, delegations, projects, runs, threadEvents,
  recoveryCommandReceipts, threadInputs, threads, threadProviderBindings, worktreeSlots } from "./schema.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { projectRunContext, readActiveRun, threadSummary } from "./thread-read-store.ts";
import { executionCursor } from "./execution-outcome-store.ts";
import { executionStatement } from "./execution-statements.ts";

export function normalizeThreadBinding(
  { projectId, worktreeId }: Pick<ThreadBinding, "projectId" | "worktreeId">,
): ThreadBinding {
  return projectId === null ? { projectId: null, worktreeId: null } : { projectId, worktreeId };
}

export function continuationContext(context: FirstExecutionContext, mode: "approval-required" | "blocked" | null | undefined): FirstExecutionContext {
  if (mode === "blocked") throw new RuntimeError("Runtime:PolicyNotAllowed", undefined, { reason: "permissionMigrationIdentityUnknown" });
  const current = projectRunContext(context);
  if (!mode) return current;
  const { maxRuntimeMode } = current.policy;
  return { ...current, policy: { ...current.policy, runtimeMode: mode,
    ...(maxRuntimeMode && { maxRuntimeMode: isRuntimeModeAbove(maxRuntimeMode, mode) ? mode : maxRuntimeMode }) } };
}

export function managedChild(db: SqliteDb, threadId: string) {
  const row = db.select({ parentThreadId: delegations.parentThreadId, parentRunId: delegations.parentRunId,
    context: runs.firstContextJson, mode: runs.continuationRuntimeMode }).from(delegations)
    .innerJoin(threads, and(eq(threads.id, delegations.childThreadId), eq(threads.parentThreadId, delegations.parentThreadId)))
    .innerJoin(runs, eq(runs.id, delegations.boundRunId))
    .where(and(eq(delegations.childThreadId, threadId), eq(runs.threadId, threadId)))
    .orderBy(desc(delegations.createdAt), desc(delegations.id)).get();
  if (!row) return undefined;
  const initialPreset = db.select({ source: delegations.presetSourceJson }).from(delegations)
    .where(and(eq(delegations.childThreadId, threadId), isNotNull(delegations.presetSourceJson)))
    .orderBy(asc(delegations.createdAt), asc(delegations.id)).get()?.source;
  return { parentThreadId: row.parentThreadId, parentRunId: row.parentRunId, context: continuationContext(row.context, row.mode),
    ...(initialPreset?.runtimeMode !== undefined && { presetRuntimeMode: initialPreset.runtimeMode }) };
}

export function readMemberFollowUpAuthority(db: SqliteDb, threadId: string): MemberFollowUpAuthority | undefined {
  const origin = db.select().from(delegations)
    .where(and(eq(delegations.childThreadId, threadId), isNull(delegations.followUpInputId)))
    .orderBy(asc(delegations.createdAt), sql`${delegations}.rowid`).get();
  const child = db.select().from(threads).where(eq(threads.id, threadId)).get();
  if (!origin || !child || child.parentThreadId !== origin.parentThreadId || !child.readOnly) return undefined;
  const parent = db.select().from(runs)
    .where(and(eq(runs.id, origin.parentRunId), eq(runs.threadId, origin.parentThreadId))).get();
  const last = db.select().from(runs).where(and(eq(runs.threadId, threadId), isNull(runs.rewoundAt)))
    .orderBy(desc(runs.createdAt), sql`${runs}.rowid DESC`).get();
  const initial = origin.boundRunId
    ? db.select().from(runs).where(and(eq(runs.id, origin.boundRunId), eq(runs.threadId, threadId))).get()
    : undefined;
  const legacy = db.select({ id: runs.id }).from(runs).where(and(eq(runs.threadId, threadId),
    eq(runs.continuationRuntimeMode, "approval-required"))).get();
  const slot = readWorkspaceBinding(db, normalizeThreadBinding(child)).slot;
  return {
    parentThreadId: origin.parentThreadId, parentRunId: origin.parentRunId,
    ...(parent && parent.continuationRuntimeMode !== "blocked" && { parentPolicy: continuationContext(parent.firstContextJson, parent.continuationRuntimeMode).policy }),
    originalIdentityUnknown: parent?.continuationRuntimeMode === "blocked" || initial?.continuationRuntimeMode === "blocked" ||
      last?.continuationRuntimeMode === "blocked",
    ...(origin.presetSourceJson?.runtimeMode !== undefined && { presetRuntimeMode: origin.presetSourceJson.runtimeMode }),
    explicitReadOnly: (origin.adoptionSnapshotJson?.requestedRuntimeMode ?? origin.runtimeMode) === "read-only",
    ...(legacy && { legacyMode: "approval-required" }),
    workspaceReadonly: slot?.readonly === true,
    ...(last && { childContext: projectRunContext(last.firstContextJson) }),
  };
}

export function readWorkspaceBinding(db: SqliteDb, binding: ThreadBinding) {
  const project = binding.projectId === null ? null :
    db.select().from(projects).where(eq(projects.id, binding.projectId)).get() ?? null;
  const slot = binding.worktreeId === null ? null :
    db.select().from(worktreeSlots).where(eq(worktreeSlots.id, binding.worktreeId)).get() ?? null;
  return { binding, project, slot };
}

export function createWorkspaceStore(db: SqliteDb): WorkspaceStore {
  const { blocked } = createConversationStore(db);
  const getThread = (id: string) => {
    if (blocked(id)) throw new RuntimeError("Thread:NotFound");
    const row = db.select().from(threads).where(eq(threads.id, id)).get();
    if (!row) throw new RuntimeError("Thread:NotFound");
    return row;
  };
  const terminalBoundary = (sourceId: string, runId: string) => db.select({ id: sql`rowid`.mapWith(Number) })
    .from(threadEvents).where(and(eq(threadEvents.threadId, sourceId), eq(threadEvents.runId, runId),
      eq(threadEvents.eventType, "runUpdated"), sql`json_extract(${threadEvents.payloadJson}, '$.run.finishedAt') is not null`,
    )).orderBy(threadEvents.seq).get()?.id;
  const requireWritableThread = (id: string) => {
    const row = getThread(id);
    if (row.readOnly) throw new RuntimeError("Thread:ReadOnly");
    return row;
  };
  const getProject: WorkspaceStore["getProject"] = id => {
    const row = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!row) throw new RuntimeError("Project:NotFound");
    return row;
  };
  // Compare inside BEGIN IMMEDIATE, before invalidation, deletion fencing or any Host cleanup.
  // changeThread appends an event in this transaction; the clock cannot regress with wall time.
  function checkLifecycleVersion(tx: WriteTxDb, id: string, expected: number | undefined) {
    if (expected !== undefined && executionCursor(tx, id) !== expected) throw new RuntimeError("Thread:LifecycleConflict");
  }
  function changeThread(db: WriteTxDb, id: string, fields: Partial<Pick<typeof threads.$inferInsert, "projectId" | "worktreeId" | "title" | "settledAt" | "archivedAt">>, at: string) {
    if (blocked(id)) throw new RuntimeError("Thread:NotFound");
    const row = db.update(threads).set({ ...fields, updatedAt: at }).where(eq(threads.id, id)).returning().get();
    if (!row) throw new RuntimeError("Thread:NotFound");
    if ("archivedAt" in fields) invalidateBoard(db, id, at);
    const thread = threadSummary(db, row);
    appendThreadEvent(db, id, { kind: "threadUpdated", thread }, at);
    return thread;
  }
  function requireProjectIdle(id: string) {
    // Rebinding a thread does not move the checkout of an already accepted Run.
    const active = db.select({ id: runs.id }).from(runs).innerJoin(threads, eq(runs.threadId, threads.id))
      .where(and(inArray(runs.status, [...ACTIVE_RUN_STATUSES]),
        or(eq(threads.projectId, id), sql`json_extract(${runs.firstContextJson}, '$.projectId') = ${id}`))).get();
    if (active) throw new RuntimeError("Workspace:Busy");
  }
  function assertIsolationIdle(db: SqliteDb, id: string, projectId: string) {
    const row = requireWritableThread(id);
    if (row.archivedAt) throw new RuntimeError("Thread:Archived");
    if (row.parentThreadId !== null || row.projectId !== projectId)
      throw new RuntimeError("Runtime:ThreadBindingChanged");
    if (readActiveRun(db, id) ||
        db.select({ id: threadInputs.id }).from(threadInputs)
          .where(and(eq(threadInputs.threadId, id), eq(threadInputs.status, "queued"))).get() ||
        db.select({ id: delegations.id }).from(delegations)
          .where(and(eq(delegations.parentThreadId, id), sql`${delegations.settledAt} IS NULL`)).get())
      throw new RuntimeError("Workspace:Busy");
    return row;
  }
  return {
    branchChildren: ids => executionStatement(db, `
      SELECT DISTINCT thread_id AS id FROM thread_events
      WHERE event_type = 'systemMarkerRecorded'
        AND json_extract(payload_json, '$.marker.markerKind') = 'branchOrigin'
        AND json_extract(payload_json, '$.marker.threadId') IN (SELECT value FROM json_each(?))
    `).all(JSON.stringify(ids)).map(row => String(row.id)),
    hasSourceRun: (threadId, runId) => !!db.select({ id: runs.id }).from(runs)
      .where(and(eq(runs.threadId, threadId), eq(runs.id, runId), sql`${runs.rewoundAt} is null`)).get(),
    claimFork: identity => withWriteTx(db, tx => {
      const source = requireWritableThread(identity.sourceId);
      if (source.archivedAt) throw new RuntimeError("Thread:Archived");
      if (blocked(identity.targetId)) throw new RuntimeError("Thread:NotFound");
      const prior = tx.select().from(forkIntents).where(eq(forkIntents.targetId, identity.targetId)).get();
      if (prior) {
        if (prior.recordedAt || Object.keys(identity).some(key => {
          const field = key as keyof typeof identity;
          return prior[field] !== identity[field];
        })) throw new RuntimeError("Thread:AlreadyExists");
        return { fresh: false, nativeId: prior.nativeId, failure: prior.failure } as const;
      }
      if (tx.select().from(threads).where(eq(threads.id, identity.targetId)).get()) throw new RuntimeError("Thread:AlreadyExists");
      const maxEventRowId = terminalBoundary(identity.sourceId, identity.runId);
      if (!maxEventRowId) throw new RuntimeError("Run:NotFound");
      tx.insert(forkIntents).values({ ...identity, maxEventRowId }).run();
      return { fresh: true } as const;
    }),
    rejectFork: (targetId, failure) => withWriteTx(db, tx => {
      tx.update(forkIntents).set({ failure }).where(and(eq(forkIntents.targetId, targetId),
        sql`${forkIntents.nativeId} is null`)).run();
    }),
    confirmFork: (targetId, nativeId) => withWriteTx(db, tx => {
      if (!tx.update(forkIntents).set({ nativeId }).where(and(eq(forkIntents.targetId, targetId),
        sql`${forkIntents.nativeId} is null and ${forkIntents.failure} is null`)).returning().get()) throw new RuntimeError("Thread:NotFound");
    }),
    recordFork: (sourceId, runId, turnNumber, childId, providerThreadId, context, at) => withWriteTx(db, db => {
      if (blocked(childId)) throw new RuntimeError("Thread:NotFound");
      const source = getThread(sourceId);
      if (source.archivedAt) throw new RuntimeError("Thread:Archived");
      if (source.readOnly) throw new RuntimeError("Thread:ReadOnly");
      if (source.projectId !== context.projectId || source.worktreeId !== context.worktreeId) throw new RuntimeError("Runtime:ThreadBindingChanged");
      if (!db.update(forkIntents).set({ recordedAt: at }).where(and(eq(forkIntents.targetId, childId),
        eq(forkIntents.sourceId, sourceId), eq(forkIntents.runId, runId), eq(forkIntents.nativeId, providerThreadId),
        eq(forkIntents.instanceId, context.selection.instanceId), sql`${forkIntents.recordedAt} is null`))
        .returning().get()) throw new RuntimeError("Thread:AlreadyExists");
      const row = db.insert(threads).values({ ...normalizeThreadBinding(context), id: childId, title: source.title,
        createdAt: at, updatedAt: at }).returning().get()!;
      const binding = { instanceId: context.selection.instanceId, providerThreadId };
      db.insert(threadProviderBindings).values({ ...binding, threadId: childId, updatedAt: at }).run();
      const thread = threadSummary(db, row);
      appendThreadEvent(db, childId, { kind: "threadUpdated", thread }, at);
      appendThreadEvent(db, childId, { kind: "bindingUpdated", binding }, at);
      appendThreadEvent(db, childId, { kind: "systemMarkerRecorded", marker: { markerKind: "branchOrigin",
        threadId: sourceId, runId, turnNumber, title: source.title, selection: context.selection, policy: { runtimeMode: context.policy.runtimeMode } } }, at);
      appendThreadEvent(db, sourceId, { kind: "systemMarkerRecorded", marker: { markerKind: "branchCreated", runId, childThreadId: childId } }, at);
      return thread;
    }),
    getProject,
    relocateProject: (id, expectedRoot, next, verifiedAlias) => withWriteTx(db, db => {
      const current = getProject(id);
      if (current.status !== "active") throw new RuntimeError("Project:Archived");
      if (current.workspaceRoot !== expectedRoot) throw new RuntimeError("Runtime:ThreadBindingChanged");
      requireProjectIdle(id);
      const owner = db.select().from(projects).where(eq(projects.workspaceRoot, next.workspaceRoot)).get();
      if (owner && owner.id !== id) throw new RuntimeError("Project:AlreadyRegistered");
      if (db.select().from(worktreeSlots).where(eq(worktreeSlots.checkoutPath, next.workspaceRoot)).get())
        throw new RuntimeError("WorktreeSlot:AlreadyRegistered");
      if (current.repositoryIdentity !== next.repositoryIdentity && current.repositoryIdentity !== verifiedAlias &&
          db.select().from(worktreeSlots).where(eq(worktreeSlots.projectId, id)).get())
        throw new RuntimeError("Runtime:WorktreeUnavailable", undefined, { reason: "unverifiedRepository" });
      return db.update(projects).set(next).where(eq(projects.id, id)).returning().get()!;
    }),
    renameProject: (id, name) => {
      const project = db.update(projects).set({ name: name.trim() }).where(eq(projects.id, id)).returning().get();
      if (!project) throw new RuntimeError("Project:NotFound");
      return project;
    },
    setProjectStatus: (id, status) => withWriteTx(db, db => {
      getProject(id);
      if (status === "archived") requireProjectIdle(id);
      return db.update(projects).set({ status }).where(eq(projects.id, id)).returning().get()!;
    }),
    projectThreadIds: id => db.select({ id: threads.id }).from(threads)
      .where(eq(threads.projectId, id)).all().map(row => row.id),
    listProjects: () => db.select().from(projects).orderBy(projects.name, projects.id).all(),
    registerProject: input => withWriteTx(db, db => {
      const project = { ...input, id: randomUUID(), status: "active" as const };
      if (!db.insert(projects).values(project).onConflictDoNothing({ target: projects.workspaceRoot }).run().changes) {
        const existing = db.select({ status: projects.status }).from(projects).where(eq(projects.workspaceRoot, input.workspaceRoot)).get();
        throw new RuntimeError(existing?.status === "archived" ? "Project:Archived" : "Project:AlreadyRegistered");
      }
      return project;
    }),
    deleteSlot: id => { db.delete(worktreeSlots).where(eq(worktreeSlots.id, id)).run(); },
    releasedDelegation: (projectId, worktreeId, path) => withReadTx(db.$client, () => {
      const slots = db.select().from(worktreeSlots).where(eq(worktreeSlots.checkoutPath, path)).all();
      const slot = slots[0];
      if (slots.length !== 1 || !slot || slot.id !== worktreeId || slot.projectId !== projectId || slot.readonly) return;
      const owners = db.select().from(threads).where(eq(threads.worktreeId, worktreeId)).all();
      const child = owners[0];
      if (owners.length !== 1 || !child?.parentThreadId || child.projectId !== projectId || blocked(child.id)) return;
      const parent = getThread(child.parentThreadId);
      if (!parent.settledAt && !parent.archivedAt) return;
      const member = managedChild(db, child.id);
      if (member?.context.worktreeId !== worktreeId || member.context.checkout?.root !== path) return;
      const latest = db.select().from(delegations).where(eq(delegations.childThreadId, child.id))
        .orderBy(desc(delegations.createdAt), desc(delegations.id)).get();
      if (latest?.status !== "completed" || !latest.settledAt || latest.cleanupState === "pending") return;
      return child.id;
    }),
    requireCheckoutIdle: (projectId, worktreeId, path) => {
      const active = db.select({ id: runs.id }).from(runs).where(and(inArray(runs.status, [...ACTIVE_RUN_STATUSES]),
        or(sql`json_extract(${runs.firstContextJson}, '$.checkout.root') = ${path}`, and(
          sql`json_extract(${runs.firstContextJson}, '$.projectId') = ${projectId}`,
          sql`json_extract(${runs.firstContextJson}, '$.worktreeId') IS ${worktreeId}`)))).get();
      if (active) throw new RuntimeError("Workspace:Busy");
    },
    listSlots: projectId => withReadTx(db.$client, () => {
      getProject(projectId);
      return db.select().from(worktreeSlots).where(eq(worktreeSlots.projectId, projectId))
        .orderBy(worktreeSlots.checkoutPath, worktreeSlots.id).all();
    }),
    registerSlot: (input, discoveredId) => withWriteTx(db, db => {
      if (getProject(input.projectId).status !== "active") throw new RuntimeError("Runtime:WorktreeUnavailable");
      const slot = { ...input, id: discoveredId ?? randomUUID() };
      if (!db.insert(worktreeSlots).values(slot).onConflictDoNothing({
        target: [worktreeSlots.projectId, worktreeSlots.checkoutPath],
      }).run().changes) throw new RuntimeError("WorktreeSlot:AlreadyRegistered");
      return slot;
    }),
    resolveBinding: binding => withReadTx(db.$client, () => readWorkspaceBinding(db, binding)),
    readBinding: (id, purpose) => withReadTx(db.$client, () => {
      const { projectId, worktreeId, archivedAt, readOnly } = getThread(id);
      if (purpose === "send" && archivedAt !== null) throw new RuntimeError("Thread:Archived");
      if (purpose === "send" && readOnly && !managedChild(db, id)) throw new RuntimeError("Thread:ReadOnly");
      return readWorkspaceBinding(db, normalizeThreadBinding({ projectId, worktreeId }));
    }),
    assertIsolationIdle: (id, projectId) => { assertIsolationIdle(db, id, projectId); },
    bindIsolation: (id, projectId, worktreeId, at) => withWriteTx(db, tx => {
      const current = assertIsolationIdle(tx, id, projectId);
      if (current.worktreeId !== null && current.worktreeId !== worktreeId)
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      const { project, slot } = readWorkspaceBinding(tx, { projectId, worktreeId });
      if (project?.status !== "active" || slot?.projectId !== projectId)
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      return current.worktreeId === worktreeId ? threadSummary(tx, current) : changeThread(tx, id, { worktreeId }, at);
    }),
    setBinding: (id, binding, at) => withWriteTx(db, db => {
      requireWritableThread(id);
      const { project, slot } = readWorkspaceBinding(db, binding);
      if ((binding.projectId !== null && project?.status !== "active") ||
          (binding.worktreeId !== null && (!project || slot?.projectId !== project.id))) {
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      }
      return changeThread(db, id, binding, at);
    }),
    rename: (id, title, at, expected) => withWriteTx(db, db => {
      requireWritableThread(id);
      checkLifecycleVersion(db, id, expected);
      return changeThread(db, id, { title: title.trim() }, at);
    }),
    pendingDeletions: () => {
      const pending = db.select({ id: threads.id, parent: threads.parentThreadId }).from(threads)
        .innerJoin(conversationDeletions, eq(conversationDeletions.threadId, threads.id)).all();
      const ids = new Set(pending.map(row => row.id));
      return pending.filter(row => !row.parent || !ids.has(row.parent)).map(row => row.id);
    },
    prepareDelete: (id, at, expected) => withWriteTx(db, tx => {
      checkLifecycleVersion(tx, id, expected);
      const row = tx.select().from(threads).where(eq(threads.id, id)).get();
      if (!row) {
        if (blocked(id)) return [];
        throw new RuntimeError("Thread:NotFound");
      }
      if (!blocked(id) && row.readOnly && !managedChild(tx, id)) throw new RuntimeError("Thread:ReadOnly");
      invalidateBoard(tx, row.parentThreadId ?? id, at);
      // Fence every owned thread and its native bindings before releasing any Provider scope.
      const ids = tx.update(threads).set({ archivedAt: at, updatedAt: at })
        .where(or(eq(threads.id, id), eq(threads.parentThreadId, id))).returning({ id: threads.id }).all().map(t => t.id);
      for (const threadId of ids) {
        tx.insert(conversationDeletions).values({ threadId, state: "cleaning", at }).onConflictDoNothing().run();
        blockDeletedImports(tx, threadId);
      }
      removeDerivedRecords(tx, ids);
      rememberDeletion(tx, ids);
      return ids;
    }),
    deleteThread: id => withWriteTx(db, tx => {
      const tree = tx.select().from(threads).where(or(eq(threads.id, id), eq(threads.parentThreadId, id))).all();
      if (!tree.some(t => t.id === id)) throw new RuntimeError("Thread:NotFound");
      const ids = tree.map(t => t.id);
      const owned = or(inArray(delegations.parentThreadId, ids), inArray(delegations.childThreadId, ids));
      if (tree.some(t => !t.archivedAt || !blocked(t.id)) || tx.select().from(delegations)
        .where(and(owned, or(sql`${delegations.settledAt} IS NULL`, eq(delegations.cleanupState, "pending")))).get())
        throw new RuntimeError("Workspace:Busy");
      removeDerivedRecords(tx, ids);
      tx.delete(delegationAuditEvents).where(inArray(delegationAuditEvents.delegationId,
        tx.select({ id: delegations.id }).from(delegations).where(owned))).run();
      tx.delete(delegations).where(owned).run();
      tx.delete(commandReceipts).where(inArray(commandReceipts.threadId, ids)).run();
      // Retire the keys without keeping deleted conversation details or permitting retargeted replay.
      tx.update(recoveryCommandReceipts).set({ threadId: null, payload: null, result: null })
        .where(inArray(recoveryCommandReceipts.threadId, ids)).run();
      // Break the input ↔ Run cycle before removing events (input updates emit events).
      tx.update(threadInputs).set({ targetRunId: null }).where(inArray(threadInputs.threadId, ids)).run();
      tx.delete(threadEvents).where(inArray(threadEvents.threadId, ids)).run();
      tx.delete(attempts).where(inArray(attempts.runId,
        tx.select({ id: runs.id }).from(runs).where(inArray(runs.threadId, ids)))).run();
      tx.delete(runs).where(inArray(runs.threadId, ids)).run();
      tx.delete(threadInputs).where(inArray(threadInputs.threadId, ids)).run();
      tx.delete(threadProviderBindings).where(inArray(threadProviderBindings.threadId, ids)).run();
      tx.delete(threads).where(inArray(threads.id, ids)).run();
      tx.update(conversationDeletions).set({ state: "deleted" }).where(inArray(conversationDeletions.threadId, ids)).run();
    }),
    archive: (id, at, expected) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      checkLifecycleVersion(db, id, expected);
      if (readActiveRun(db, id)) throw new RuntimeError("Thread:BusyCannotArchive");
      return row.archivedAt !== null ? threadSummary(db, row) : changeThread(db, id, { archivedAt: at }, at);
    }),
    restore: (id, at, expected) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      checkLifecycleVersion(db, id, expected);
      return row.archivedAt === null ? threadSummary(db, row) : changeThread(db, id, { archivedAt: null }, at);
    }),
    settle: (id, at, expected) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      checkLifecycleVersion(db, id, expected);
      if (readActiveRun(db, id)) throw new RuntimeError("Thread:BusyCannotSettle");
      return row.settledAt !== null ? threadSummary(db, row) : changeThread(db, id, { settledAt: at }, at);
    }),
    unsettle: (id, at, expected) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      checkLifecycleVersion(db, id, expected);
      return row.settledAt === null ? threadSummary(db, row) : changeThread(db, id, { settledAt: null }, at);
    }),
  };
}
