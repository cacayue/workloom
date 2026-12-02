import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { RuntimeError } from "../../runtime/runtime-errors.ts";
import type { ThreadBinding } from "@workloom/contracts";
import type { WorkspaceStore } from "../../runtime/runtime-ports.ts";
import { type SqliteDb, withReadTx, withWriteTx } from "../sqlite.ts";
import { projects, threads, worktreeSlots } from "./schema.ts";
import { appendThreadEvent } from "./thread-events.ts";
import { readActiveRun, threadSummary } from "./thread-read-store.ts";

export function normalizeThreadBinding(
  { projectId, worktreeId }: Pick<ThreadBinding, "projectId" | "worktreeId">,
): ThreadBinding {
  return projectId === null ? { projectId: null, worktreeId: null } : { projectId, worktreeId };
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
  const getProject: WorkspaceStore["getProject"] = id => {
    const row = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!row) throw new RuntimeError("Project:NotFound");
    return row;
  };
  function changeThread(id: string, fields: Partial<Pick<typeof threads.$inferInsert, "projectId" | "worktreeId" | "title" | "settledAt">>, at: string) {
    const row = db.update(threads).set({ ...fields, updatedAt: at }).where(eq(threads.id, id)).returning().get();
    if (!row) throw new RuntimeError("Thread:NotFound");
    const thread = threadSummary(db, row);
    appendThreadEvent(db, id, { kind: "threadUpdated", thread }, at);
    return thread;
  }
  return {
    getProject,
    listProjects: () => db.select().from(projects).orderBy(projects.name, projects.id).all(),
    registerProject: input => withWriteTx(db.$client, () => {
      const project = { ...input, id: randomUUID(), status: "active" as const };
      if (!db.insert(projects).values(project).onConflictDoNothing({ target: projects.workspaceRoot }).run().changes) {
        throw new RuntimeError("Project:AlreadyRegistered");
      }
      return project;
    }),
    listSlots: projectId => withReadTx(db.$client, () => {
      getProject(projectId);
      return db.select().from(worktreeSlots).where(eq(worktreeSlots.projectId, projectId))
        .orderBy(worktreeSlots.checkoutPath, worktreeSlots.id).all();
    }),
    registerSlot: input => withWriteTx(db.$client, () => {
      if (getProject(input.projectId).status !== "active") throw new RuntimeError("Runtime:WorktreeUnavailable");
      const slot = { ...input, id: randomUUID() };
      if (!db.insert(worktreeSlots).values(slot).onConflictDoNothing({
        target: [worktreeSlots.projectId, worktreeSlots.checkoutPath],
      }).run().changes) throw new RuntimeError("WorktreeSlot:AlreadyRegistered");
      return slot;
    }),
    resolveBinding: binding => withReadTx(db.$client, () => readWorkspaceBinding(db, binding)),
    readBinding: id => withReadTx(db.$client, () => {
      const { projectId, worktreeId } = getThread(id);
      return readWorkspaceBinding(db, normalizeThreadBinding({ projectId, worktreeId }));
    }),
    setBinding: (id, binding, at) => withWriteTx(db.$client, () => {
      getThread(id);
      const { project, slot } = readWorkspaceBinding(db, binding);
      if ((binding.projectId !== null && project?.status !== "active") ||
          (binding.worktreeId !== null && (!project || slot?.projectId !== project.id))) {
        throw new RuntimeError("Runtime:WorktreeUnavailable");
      }
      return changeThread(id, binding, at);
    }),
    rename: (id, title, at) => withWriteTx(db.$client, () => changeThread(id, { title: title.trim() }, at)),
    settle: (id, at) => withWriteTx(db.$client, () => {
      const row = getThread(id);
      if (readActiveRun(db, id)) throw new RuntimeError("Thread:BusyCannotSettle");
      return row.settledAt !== null ? threadSummary(db, row) : changeThread(id, { settledAt: at }, at);
    }),
    unsettle: (id, at) => withWriteTx(db.$client, () => {
      const row = getThread(id);
      return row.settledAt === null ? threadSummary(db, row) : changeThread(id, { settledAt: null }, at);
    }),
  };
}
