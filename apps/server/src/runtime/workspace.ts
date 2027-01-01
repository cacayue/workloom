import type { ServerSettings } from "@workloom/contracts";
import { git, readGitWorktree, readGitWorktrees, isDirty, workspaceGit } from "./workspace-git.ts";
import { constants } from "node:fs";
import { access, mkdir, readdir, lstat, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { FirstExecutionContext, Project, RuntimeMode, SetThreadBindingBody, WorktreeSlotView } from "@workloom/contracts";
import { expandHomePath } from "./filesystem.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { WorkspaceBinding, WorkspaceStore } from "../shared/ports/runtime-stores.ts";

const unavailable = (reason?: "directory" | "pathChanged" | "repositoryMismatch") =>
  new RuntimeError("Runtime:WorktreeUnavailable", undefined, reason && { reason });
function nonRootPath(path: string) {
  const normalized = resolve(path);
  if (!isAbsolute(path) || normalized === dirname(normalized)) throw new RuntimeError("Workspace:InvalidPath");
  return normalized;
}

async function directory(path: string, mode: RuntimeMode) {
  if (!isAbsolute(path)) throw unavailable();
  try {
    const root = await realpath(path);
    if (!(await stat(root)).isDirectory()) throw unavailable();
    await access(root, constants.R_OK | constants.X_OK |
      (mode === "read-only" || mode === "approval-required" ? 0 : constants.W_OK));
    return root;
  } catch {
    throw unavailable("directory");
  }
}

async function hasGitMarker(path: string) {
  for (;;) {
    try {
      await lstat(join(path, ".git"));
      return true;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    const parent = dirname(path);
    if (parent === path) return false;
    path = parent;
  }
}

async function directoryKey(path: string) {
  const info = await lstat(path, { bigint: true });
  if (!info.isDirectory() || !info.ino || !info.birthtimeNs) return null;
  return [info.dev, info.ino, info.birthtimeNs].join(":");
}

async function checkoutIdentity(root: string) {
  try {
    const args = ["-C", root, "rev-parse", "--path-format=absolute"];
    let paths: string[];
    try {
      paths = (await git([...args, "--show-toplevel", "--git-common-dir"])).replace(/\n$/, "").split("\n");
    } catch (error) {
      if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" &&
          error.stderr.startsWith("fatal: not a git repository ") && !await hasGitMarker(root)) return null;
      throw error;
    }
    // Git prints both paths on separate lines. Read them individually when a path contains a newline.
    const [top, common] = paths.length === 2 ? paths : [
      (await git([...args, "--show-toplevel"])).replace(/\n$/, ""),
      (await git([...args, "--git-common-dir"])).replace(/\n$/, ""),
    ];
    if (!top || !common || await realpath(top) !== root) throw unavailable();
    return await realpath(common);
  } catch {
    throw unavailable();
  }
}

async function inspectCheckout(root: string, project: Pick<Project, "workspaceRoot" | "repositoryIdentity"> & { directoryIdentity?: string | null }, mode: RuntimeMode) {
  if (await directory(root, mode) !== root) throw unavailable(root === project.workspaceRoot ? "pathChanged" : undefined);
  if (root === project.workspaceRoot && project.directoryIdentity && await directoryKey(root) !== project.directoryIdentity)
    throw unavailable("pathChanged");
  if (await checkoutIdentity(root) !== project.repositoryIdentity) throw unavailable("repositoryMismatch");
  if (project.repositoryIdentity === null) {
    if (root !== project.workspaceRoot) throw unavailable();
    return null;
  }
  const state = await readGitWorktree(root).catch(() => { throw unavailable(); });
  if (!state || state.prunable) throw unavailable();
  return state;
}

export async function verifyNonGitDirectory(path: string, mode: RuntimeMode) {
  const root = await directory(path, mode);
  if (root !== path || await hasGitMarker(root) || await checkoutIdentity(root) !== null) throw unavailable();
  return root;
}

export function createWorkspace(store: WorkspaceStore, settings?: () => ServerSettings, baseDir?: string) {
  async function inspectProject(workspaceRoot: string) {
    const expanded = nonRootPath(expandHomePath(workspaceRoot));
    const root = nonRootPath(await directory(expanded, "read-only"));
    const directoryIdentity = await directoryKey(root);
    const repositoryIdentity = await checkoutIdentity(root);
    if (repositoryIdentity !== null) await inspectCheckout(root, { workspaceRoot: root, repositoryIdentity }, "read-only");
    if (directoryIdentity !== await directoryKey(root)) throw unavailable("pathChanged");
    return { workspaceRoot: root, repositoryIdentity, directoryIdentity };
  }
  async function registerProject({ name, workspaceRoot }: { name: string; workspaceRoot: string }) {
    return store.registerProject({ name: name.trim(), ...await inspectProject(workspaceRoot) });
  }
  const worktrees = workspaceGit(store, inspectCheckout, settings, baseDir);
  async function requireSlot(projectId: string, slotId: string) {
    const { project, slot } = store.resolveBinding({ projectId, worktreeId: slotId });
    if (project?.status !== "active" || slot?.projectId !== projectId || slot.checkoutPath === project.workspaceRoot)
      throw unavailable();
    await inspectCheckout(slot.checkoutPath, project, "read-only");
  }
  return {
    async isolateThread(id: string, request: Extract<SetThreadBindingBody, { isolateWorktree: unknown }>, now: () => string, authorize: () => Promise<void>) {
      const { projectId, worktreeId, isolateWorktree } = request;
      store.assertIsolationIdle(id, projectId);
      const existing = store.readBinding(id).binding.worktreeId;
      if (existing && (worktreeId || isolateWorktree.newWorktreeId) && existing !== (worktreeId ?? isolateWorktree.newWorktreeId))
        throw new RuntimeError("Runtime:ThreadBindingChanged");
      const selected = existing ?? worktreeId;
      if (selected) {
        await requireSlot(projectId, selected);
        await authorize();
        return store.bindIsolation(id, projectId, selected, now());
      }
      const overview = await worktrees.gitOverview(projectId);
      const base = isolateWorktree.baseBranch ?? settings?.().projectOverrides?.[projectId]?.defaultBaseBranch ??
        overview.defaultBranch ?? overview.branch;
      if (!base) throw new RuntimeError(overview.isGit ? "Git:BranchNotFound" : "Workspace:NotGitRepository");
      await authorize();
      const created = await worktrees.isolate(projectId, base, { outside: true, newWorktreeId: isolateWorktree.newWorktreeId });
      let thread;
      try {
        await requireSlot(projectId, created.slot.id);
        await authorize();
        thread = store.bindIsolation(id, projectId, created.slot.id, now());
      } catch (error) {
        await created.rollback();
        throw error;
      }
      await created.unlock().catch(error => console.warn("Thread isolation committed; could not unlock worktree", created.slot.id, error));
      return thread;
    },
    async adoptionTarget(id: string) {
      const project = store.getProject(id);
      const root = project.workspaceRoot;
      if (project.repositoryIdentity !== null || project.status !== "active") return null;
      const marker = join(root, ".git");
      const metadata = await directoryKey(marker).catch(() => null);
      if (!metadata || await realpath(root) !== root) return null;
      const next = await inspectProject(root);
      if (!next.directoryIdentity || next.repositoryIdentity !== marker || await directoryKey(marker) !== metadata) return null;
      const target = JSON.stringify([id, root, project.directoryIdentity, next.directoryIdentity, metadata]);
      return { target, next, automatic: project.directoryIdentity === next.directoryIdentity };
    },
    listProjects: store.listProjects,
    ...worktrees,
    registerProject,
    async relocateProject(id: string, expectedRoot: string, workspaceRoot: string) {
      const current = store.getProject(id);
      const next = await inspectProject(workspaceRoot);
      // Only an explicitly selected alias of both the old checkout and Git common directory proves continuity.
      const previousIdentity = current.repositoryIdentity;
      const alias = previousIdentity && next.repositoryIdentity && previousIdentity !== next.repositoryIdentity &&
        await realpath(expectedRoot).catch(() => null) === next.workspaceRoot &&
        await realpath(previousIdentity).catch(() => null) === next.repositoryIdentity;
      return store.relocateProject(id, expectedRoot, next, alias ? previousIdentity : undefined);
    },
    async createProject({ name, parentDir, initGit }: { name: string; parentDir: string; initGit: boolean }) {
      const parent = nonRootPath(await directory(nonRootPath(expandHomePath(parentDir)), "full-access"));
      const workspaceRoot = join(parent, name.trim());
      if (!initGit && await hasGitMarker(parent)) throw unavailable();
      try { await mkdir(workspaceRoot); }
      catch (error) {
        if (error instanceof Error && "code" in error && error.code === "EEXIST") throw new RuntimeError("Project:DirectoryExists");
        throw error;
      }
      if (initGit) await git(["init", "--", workspaceRoot]);
      return registerProject({ name, workspaceRoot });
    },
    async searchFiles(projectId: string, query: { worktreeId?: string; query?: string; limit?: string }) {
      const project = store.getProject(projectId);
      const slot = query.worktreeId && store.listSlots(projectId).find(item => item.id === query.worktreeId);
      if (project.status !== "active" || (query.worktreeId && !slot)) throw unavailable();
      const root = slot ? slot.checkoutPath : project.workspaceRoot;
      const state = await inspectCheckout(root, project, "read-only");
      const needle = (query.query ?? "").toLowerCase();
      const limit = Math.min(50, Number(query.limit ?? 20));
      const items: { path: string; directory?: string }[] = [];
      function add(path: string) {
        if (path && path.toLowerCase().includes(needle)) items.push({ path, ...(path.includes("/") && { directory: dirname(path) }) });
      }
      async function scan(prefix: string, depth: number) {
        for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
          if (items.length >= limit) break;
          if (entry.name === ".git" || entry.name === "node_modules") continue;
          const path = prefix + entry.name;
          if (entry.isDirectory() && depth < 4) await scan(path + "/", depth + 1);
          else if (entry.isFile()) add(path);
        }
      }
      if (state) {
        for (const path of (await git(["-C", root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"])).split("\0")) {
          add(path);
          if (items.length >= limit) break;
        }
      } else await scan("", 0);
      return { items };
    },
    async listSlots(projectId: string): Promise<WorktreeSlotView[]> {
      const slots = store.listSlots(projectId);
      const project = store.getProject(projectId);
      const identity = project.repositoryIdentity;
      if (identity === null) return slots.map(slot => ({ ...slot, git: null }));
      const records = await readGitWorktrees([`--git-dir=${identity}`]).catch(() => null);
      return Promise.all(slots.map(async slot => {
        const prunable = records?.get(slot.checkoutPath);
        const git = prunable?.prunable ? prunable : await inspectCheckout(slot.checkoutPath, project, "read-only").catch(() => null);
        return { ...slot, git, ...(git && !git.prunable && { dirty: await isDirty(slot.checkoutPath) }) };
      }));
    },
    async registerSlot(projectId: string, { checkoutPath, readonly }: { checkoutPath: string; readonly: boolean }) {
      const project = store.getProject(projectId);
      if (project.status !== "active") throw unavailable();
      const root = await directory(checkoutPath, "read-only");
      const git = await inspectCheckout(root, project, "read-only");
      return { ...store.registerSlot({ projectId, checkoutPath: root, readonly }), git };
    },
    async prepare(checked: WorkspaceBinding, mode: RuntimeMode): Promise<FirstExecutionContext["checkout"]> {
      const { binding, project, slot } = checked;
      if (binding.projectId === null) return null;
      if (!project || project.status !== "active" ||
          (binding.worktreeId !== null && slot?.projectId !== project.id)) throw unavailable();
      if (slot?.readonly && mode !== "read-only") throw new RuntimeError("Runtime:PolicyNotAllowed");
      const root = slot?.checkoutPath ?? project.workspaceRoot;
      const git = await inspectCheckout(root, project, mode);
      return { root, branch: git?.branch ?? null, head: git?.head ?? null };
    },
    async recheck(context: FirstExecutionContext) {
      if (context.projectId === null) return;
      const project = store.getProject(context.projectId);
      if (project.status !== "active" || !context.checkout || context.checkout.root !== context.policy.cwd) throw unavailable();
      await inspectCheckout(context.checkout.root, project, context.policy.runtimeMode);
    },
    async setBinding(id: string, request: Exclude<SetThreadBindingBody, { isolateWorktree: unknown }>, at: string) {
      const { expectedBinding, ...next } = request;
      const current = store.readBinding(id);
      if (expectedBinding && (expectedBinding.projectId !== current.binding.projectId ||
        expectedBinding.worktreeId !== current.binding.worktreeId)) throw new RuntimeError("Runtime:ThreadBindingChanged");
      if (current.binding.projectId !== null && (current.binding.projectId !== next.projectId || current.binding.worktreeId !== next.worktreeId)) {
        const { project, slot, binding } = current;
        if (project?.status === "active" && (!binding.worktreeId || slot)) {
          const valid = await inspectCheckout(slot?.checkoutPath ?? project.workspaceRoot, project, "read-only").then(() => true, () => false);
          if (valid) throw new RuntimeError("Runtime:ThreadBindingChanged");
        }
      }
      if (next.projectId !== null) {
        const { project, slot } = store.resolveBinding(next);
        if (project?.status !== "active" || (next.worktreeId !== null && slot?.projectId !== project.id)) throw unavailable();
        await inspectCheckout(slot?.checkoutPath ?? project.workspaceRoot, project, "read-only");
      }
      return store.setBinding(id, next, at);
    },
    rename: store.rename,
  };
}
