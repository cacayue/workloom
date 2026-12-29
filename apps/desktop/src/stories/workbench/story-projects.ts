import {
  directoryBrowseResultSchema, errorEnvelopeSchema, projectsContract, type Project, type ThreadSnapshotWithHistory, type ThreadSummary, type WorktreeSlotView,
} from "@workloom/contracts";

export interface WorkspaceFixture {
  projects: readonly Project[];
  slots: readonly WorktreeSlotView[];
  rows: readonly ThreadSummary[];
  snapshots?: Record<string, Pick<ThreadSnapshotWithHistory, "pendingRequests" | "runs">>;
  mainBranch: string;
  unborn?: boolean;
  branches?: readonly string[];
  collapsed?: readonly string[];
  visits?: Record<string, string>;
  settingsProject?: string;
  loading?: boolean;
}

export function projectResponses(fixture: WorkspaceFixture) {
  const projects = [...fixture.projects];
  const slots = [...fixture.slots];
  const heads = new Map(fixture.projects.filter(p => p.repositoryIdentity).map(p => [p.id, fixture.mainBranch]));
  return async (request: Request, body: Record<string, string | boolean> | null) => {
    const { pathname, searchParams } = new URL(request.url);
    const method = request.method;
    const [, , resource, projectId, action, slotId, subaction] = pathname.split("/");
    if (resource === "filesystem" && projectId === "directories" && method === "GET") {
      const target = searchParams.get("path");
      const root = !target || target === "~" ? "/workspace" : target;
      return Response.json(directoryBrowseResultSchema.parse({ status: "ready", currentPath: root, canonicalPath: root, parentPath: root === "/workspace" ? "/" : "/workspace",
        separator: "/", defaultRoot: "/workspace", projectsRoot: "/workspace",
        entries: root === "/workspace" ? ["cafe", "notes", "project"].map(name => ({ name, fullPath: root + "/" + name })) : [] }));
    }
    if (resource !== "projects") return;
    const json = (key: keyof typeof projectsContract, value: unknown) => Response.json(projectsContract[key]["~orpc"].outputSchema!.parse(value));
    if (!projectId && method === "GET") {
      if (fixture.loading) await new Promise<void>((_, reject) => {
        request.signal.throwIfAborted();
        request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
      });
      return json("list", projects);
    }
    if ((!projectId || projectId === "create") && method === "POST" && body) {
      const root = projectId ? body.parentDir + "/" + body.name : String(body.workspaceRoot);
      if (projects.some(p => p.workspaceRoot === root)) return Response.json(errorEnvelopeSchema.parse({ error: { code: "Project:AlreadyRegistered", message: "Already registered" } }), { status: 409 });
      const project = { id: crypto.randomUUID(), name: String(body.name), workspaceRoot: root, status: "active" as const, repositoryIdentity: body.initGit ? root + "/.git" : null };
      projects.push(project);
      if (project.repositoryIdentity) heads.set(project.id, fixture.mainBranch);
      return json(projectId ? "create" : "register", project);
    }
    const index = projects.findIndex(p => p.id === projectId);
    const project = projects[index];
    if (!project) return;
    const branch = fixture.unborn ? null : heads.get(project.id) ?? null;
    const overview = { isGit: branch !== null || !!fixture.unborn, branch, dirty: false, head: null };
    const bound = slots.filter(s => s.projectId === project.id);
    if (method === "GET" && action === "git-overview") return json("gitOverview", overview);
    if (method === "GET" && action === "worktree-slots") return json("listWorktreeSlots", bound);
    if (method === "POST" && action === "branches" && slotId === "sync") {
      const names = new Set([...(branch ? [branch] : []), ...bound.flatMap(s => s.git?.branch ?? []), ...fixture.branches ?? []]);
      return json("syncBranches", { currentBranch: branch, dirty: false, items: [...names].map(name => ({ name, isCurrent: name === branch, occupiedSlotId: bound.find(s => s.git?.branch === name)?.id ?? null })) });
    }
    if (method === "POST" && action === "branches" && slotId === "checkout" && typeof body?.branch === "string") {
      heads.set(project.id, body.branch);
      return json("checkoutBranch", { ...overview, branch: body.branch });
    }
    if (method === "POST" && action === "worktree-slots" && slotId === "forget-missing") {
      const ids = body?.staleIds;
      const missing = bound.filter(slot => !slot.git && Array.isArray(ids) && ids.includes(slot.id));
      for (const slot of missing) slots.splice(slots.indexOf(slot), 1);
      return json("forgetMissingWorktrees", { removed: missing.length });
    }
    if (method === "POST" && action === "worktree-slots" && subaction === "remove") {
      const slot = bound.find(s => s.id === slotId);
      if (!slot) return;
      slots.splice(slots.indexOf(slot), 1);
      return json("removeWorktree", { branchDeleted: body?.deleteMergedBranch === true });
    }
    if (method === "PATCH" && !action && typeof body?.name === "string") {
      projects[index] = { ...project, name: body.name };
      return json("update", projects[index]);
    }
    if (method === "POST" && (action === "archive" || action === "restore")) {
      projects[index] = { ...project, status: action === "archive" ? "archived" : "active" };
      return json(action, projects[index]);
    }
  };
}
