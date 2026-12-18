import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { ACTIVE_RUN_STATUSES, type ThreadBinding } from "@workloom/contracts";
import type { WorkspaceStore } from "../../shared/ports/runtime-stores.ts";
import { type WriteTxDb, type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { attempts, commandReceipts, delegationAuditEvents, delegations, deliverableResponsibilities, projects, runs, threadEvents,
  threadInputs, threads, threadProviderBindings, worktreeSlots } from "./schema.ts";
import { appendThreadEvent, invalidateBoard } from "./thread-events.ts";
import { readActiveRun, threadSummary } from "./thread-read-store.ts";

export function normalizeThreadBinding(
  { projectId, worktreeId }: Pick<ThreadBinding, "projectId" | "worktreeId">,
): ThreadBinding {
  return projectId === null ? { projectId: null, worktreeId: null } : { projectId, worktreeId };
}

export function managedChild(db: SqliteDb, threadId: string) {
  return db.select({ parentThreadId: delegations.parentThreadId, parentRunId: delegations.parentRunId,
    context: runs.firstContextJson }).from(delegations)
    .innerJoin(threads, and(eq(threads.id, delegations.childThreadId), eq(threads.parentThreadId, delegations.parentThreadId)))
    .innerJoin(runs, eq(runs.id, delegations.boundRunId))
    .where(and(eq(delegations.childThreadId, threadId), eq(runs.threadId, threadId)))
    .orderBy(desc(delegations.createdAt), desc(delegations.id)).get();
}

export function readWorkspaceBinding(db: SqliteDb, binding: ThreadBinding) {
  const project = binding.projectId === null ? null :
    db.select().from(projects).where(eq(projects.id, binding.projectId)).get() ?? null;
  const slot = binding.worktreeId === null ? null :
    db.select().from(worktreeSlots).where(eq(worktreeSlots.id, binding.worktreeId)).get() ?? null;
  return { binding, project, slot };
}

export function createWorkspaceStore(db: SqliteDb): WorkspaceStore {
  const getThread = (id: string) => {
    const row = db.select().from(threads).where(eq(threads.id, id)).get();
    if (!row) throw new RuntimeError("Thread:NotFound");
    return row;
  };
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
  function changeThread(db: WriteTxDb, id: string, fields: Partial<Pick<typeof threads.$inferInsert, "projectId" | "worktreeId" | "title" | "settledAt" | "archivedAt">>, at: string) {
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
  return {
    recordFork: (sourceId, runId, turnNumber, childId, providerThreadId, context, at) => withWriteTx(db, db => {
      const source = getThread(sourceId);
      if (source.archivedAt) throw new RuntimeError("Thread:Archived");
      if (source.readOnly) throw new RuntimeError("Thread:ReadOnly");
      if (source.projectId !== context.projectId || source.worktreeId !== context.worktreeId) throw new RuntimeError("Runtime:ThreadBindingChanged");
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
    setBinding: (id, binding, at) => withWriteTx(db, db => {
      requireWritableThread(id);
      const { project, slot } = readWorkspaceBinding(db, binding);
      if ((binding.projectId !== null && project?.status !== "active") ||
          (binding.worktreeId !== null && (!project || slot?.projectId !== project.id))) {
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      }
      return changeThread(db, id, binding, at);
    }),
    rename: (id, title, at) => withWriteTx(db, db => {
      requireWritableThread(id);
      return changeThread(db, id, { title: title.trim() }, at);
    }),
    prepareDelete: (id, at) => withWriteTx(db, tx => {
      const row = getThread(id);
      if (row.readOnly && !managedChild(tx, id)) throw new RuntimeError("Thread:ReadOnly");
      const treeIds = tx.select({ id: threads.id }).from(threads)
        .where(or(eq(threads.id, id), eq(threads.parentThreadId, id))).all().map(t => t.id);
      const activeDeliverables = tx.select({
        deliverableRef: deliverableResponsibilities.deliverableRef,
        title: deliverableResponsibilities.title,
      })
        .from(deliverableResponsibilities)
        .where(and(inArray(deliverableResponsibilities.ownerThreadId, treeIds), eq(deliverableResponsibilities.status, "active")))
        .orderBy(desc(deliverableResponsibilities.updatedAt), deliverableResponsibilities.deliverableRef)
        .all();
      if (activeDeliverables.length > 0) {
        const list = activeDeliverables
          .map(item => (item.title ? `${item.title} (${item.deliverableRef})` : item.deliverableRef))
          .join("、");
        throw new RuntimeError("Workspace:Busy", `当前线程仍持有 ${activeDeliverables.length} 项未处置的交付责任（${list}），请先正式移交或确认终止后再删除。`);
      }
      invalidateBoard(tx, row.parentThreadId ?? id, at);
      // Fence admission while the Host releases Provider scopes outside the transaction.
      return tx.update(threads).set({ archivedAt: at, updatedAt: at })
        .where(or(eq(threads.id, id), eq(threads.parentThreadId, id))).returning({ id: threads.id }).all().map(t => t.id);
    }),
    deleteThread: id => withWriteTx(db, tx => {
      const tree = tx.select().from(threads).where(or(eq(threads.id, id), eq(threads.parentThreadId, id))).all();
      if (!tree.some(t => t.id === id)) throw new RuntimeError("Thread:NotFound");
      const ids = tree.map(t => t.id);
      const activeDeliverables = tx.select({
        deliverableRef: deliverableResponsibilities.deliverableRef,
        title: deliverableResponsibilities.title,
      })
        .from(deliverableResponsibilities)
        .where(and(inArray(deliverableResponsibilities.ownerThreadId, ids), eq(deliverableResponsibilities.status, "active")))
        .orderBy(desc(deliverableResponsibilities.updatedAt), deliverableResponsibilities.deliverableRef)
        .all();
      if (activeDeliverables.length > 0) {
        const list = activeDeliverables
          .map(item => (item.title ? `${item.title} (${item.deliverableRef})` : item.deliverableRef))
          .join("、");
        throw new RuntimeError("Workspace:Busy", `当前线程仍持有 ${activeDeliverables.length} 项未处置的交付责任（${list}），请先正式移交或确认终止后再删除。`);
      }
      const owned = or(inArray(delegations.parentThreadId, ids), inArray(delegations.childThreadId, ids));
      if (tree.some(t => !t.archivedAt) || tx.select().from(delegations)
        .where(and(owned, or(sql`${delegations.settledAt} IS NULL`, eq(delegations.cleanupState, "pending")))).get())
        throw new RuntimeError("Workspace:Busy");
      tx.delete(delegationAuditEvents).where(inArray(delegationAuditEvents.delegationId,
        tx.select({ id: delegations.id }).from(delegations).where(owned))).run();
      tx.delete(delegations).where(owned).run();
      tx.delete(commandReceipts).where(inArray(commandReceipts.threadId, ids)).run();
      // Break the input ↔ Run cycle before removing events (input updates emit events).
      tx.update(threadInputs).set({ targetRunId: null }).where(inArray(threadInputs.threadId, ids)).run();
      tx.delete(threadEvents).where(inArray(threadEvents.threadId, ids)).run();
      tx.delete(attempts).where(inArray(attempts.runId,
        tx.select({ id: runs.id }).from(runs).where(inArray(runs.threadId, ids)))).run();
      tx.delete(runs).where(inArray(runs.threadId, ids)).run();
      tx.delete(threadInputs).where(inArray(threadInputs.threadId, ids)).run();
      tx.delete(threadProviderBindings).where(inArray(threadProviderBindings.threadId, ids)).run();
      tx.delete(threads).where(inArray(threads.id, ids)).run();
    }),
    archive: (id, at) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      if (readActiveRun(db, id)) throw new RuntimeError("Thread:BusyCannotArchive");
      return row.archivedAt !== null ? threadSummary(db, row) : changeThread(db, id, { archivedAt: at }, at);
    }),
    restore: (id, at) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      return row.archivedAt === null ? threadSummary(db, row) : changeThread(db, id, { archivedAt: null }, at);
    }),
    settle: (id, at) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      if (readActiveRun(db, id)) throw new RuntimeError("Thread:BusyCannotSettle");
      return row.settledAt !== null ? threadSummary(db, row) : changeThread(db, id, { settledAt: at }, at);
    }),
    unsettle: (id, at) => withWriteTx(db, db => {
      const row = requireWritableThread(id);
      return row.settledAt === null ? threadSummary(db, row) : changeThread(db, id, { settledAt: null }, at);
    }),
  };
}
