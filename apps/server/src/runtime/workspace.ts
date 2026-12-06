import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, readdir, lstat, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { FirstExecutionContext, GitWorktreeState, Project, RuntimeMode, WorktreeSlotView } from "@workloom/contracts";
import { expandHomePath } from "./filesystem.ts";
import { RuntimeError } from "./runtime-errors.ts";
import type { WorkspaceBinding, WorkspaceStore } from "./runtime-ports.ts";

const unavailable = () => new RuntimeError("Runtime:WorktreeUnavailable");
const exec = promisify(execFile);
const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("GIT_"))),
  GIT_OPTIONAL_LOCKS: "0",
  LC_ALL: "C",
};

async function git(args: string[]) {
  const { stdout } = await exec("git", args, { env: gitEnv, timeout: 5000, windowsHide: true });
  return stdout;
}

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
    throw unavailable();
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

async function checkoutIdentity(root: string) {
  try {
    let top: string;
    try {
      top = (await git(["-C", root, "rev-parse", "--show-toplevel"])).replace(/\n$/, "");
    } catch (error) {
      if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" &&
          error.stderr.startsWith("fatal: not a git repository ") && !await hasGitMarker(root)) return null;
      throw error;
    }
    if (await realpath(top) !== root) throw unavailable();
    const common = (await git(["-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"])).replace(/\n$/, "");
    return await realpath(common);
  } catch {
    throw unavailable();
  }
}

async function readGitWorktrees(location: string[]) {
  const data = await git([...location, "worktree", "list", "--porcelain", "-z"]);
  const records = new Map<string, GitWorktreeState>();
  for (const record of data.split("\0\0")) {
    const [path, ...fields] = record.split("\0");
    if (!path?.startsWith("worktree ") || fields.includes("bare")) continue;
    const branch = fields.find(field => field.startsWith("branch refs/heads/"))?.slice("branch refs/heads/".length) ?? null;
    const hash = fields.find(field => field.startsWith("HEAD "))?.slice(5);
    const flag = (name: string) => fields.some(field => field === name || field.startsWith(name + " "));
    const listed = path.slice("worktree ".length);
    const canonical = await realpath(listed).catch(() => listed);
    records.set(canonical, { branch, head: hash && !/^0+$/.test(hash) ? hash : null,
      locked: flag("locked"), prunable: flag("prunable") });
  }
  return records;
}

async function inspectCheckout(root: string, project: Pick<Project, "workspaceRoot" | "repositoryIdentity">, mode: RuntimeMode) {
  if (await directory(root, mode) !== root || await checkoutIdentity(root) !== project.repositoryIdentity) throw unavailable();
  if (project.repositoryIdentity === null) {
    if (root !== project.workspaceRoot) throw unavailable();
    return null;
  }
  const records = await readGitWorktrees(["-C", root]).catch(() => { throw unavailable(); });
  const state = records.get(root);
  if (!state || state.prunable) throw unavailable();
  return state;
}

export async function verifyNonGitDirectory(path: string, mode: RuntimeMode) {
  const root = await directory(path, mode);
  if (root !== path || await hasGitMarker(root) || await checkoutIdentity(root) !== null) throw unavailable();
  return root;
}

export function createWorkspace(store: WorkspaceStore) {
  async function registerProject({ name, workspaceRoot }: { name: string; workspaceRoot: string }) {
    const expanded = nonRootPath(expandHomePath(workspaceRoot));
    const root = nonRootPath(await directory(expanded, "read-only"));
    const repositoryIdentity = await checkoutIdentity(root);
    if (repositoryIdentity !== null) await inspectCheckout(root, { workspaceRoot: root, repositoryIdentity }, "read-only");
    return store.registerProject({ name: name.trim(), workspaceRoot: root, repositoryIdentity });
  }
  return {
    listProjects: store.listProjects,
    registerProject,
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
        return { ...slot, git };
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
    setBinding: store.setBinding,
    rename: store.rename,
  };
}
