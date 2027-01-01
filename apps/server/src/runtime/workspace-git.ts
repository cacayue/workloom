import { baseGitEnv } from "./git-env.ts";
import { availableParallelism } from "node:os";
import { measureRuntime } from "../shared/measurement-context.ts";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { runtimePaths } from "../shared/runtime-paths.ts";
import type { ServerSettings } from "@workloom/contracts";
import { basename, dirname, join, relative, isAbsolute, sep } from "node:path";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { mkdir, realpath, lstat } from "node:fs/promises";
import { promisify } from "node:util";
import type { WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import type { GitWorktreeState, Project, RuntimeMode } from "@workloom/contracts";

const exec = promisify(execFile);
const gitEnv = baseGitEnv(process.env);

export async function git(args: string[]) {
  const { stdout } = await exec("git", args, { env: gitEnv, timeout: 5000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return stdout;
}

async function worktreeRecords(location: string[], skipCreating: boolean) {
  const data = await git([...location, "worktree", "list", "--porcelain", "-z"]);
  return data.split("\0\0").flatMap(record => {
    const [path, ...fields] = record.split("\0");
    if (!path?.startsWith("worktree ") || fields.includes("bare")) return [];
    if (skipCreating && fields.some(field => field.startsWith("locked wl-create-"))) return [];
    const branch = fields.find(field => field.startsWith("branch refs/heads/"))?.slice("branch refs/heads/".length) ?? null;
    const hash = fields.find(field => field.startsWith("HEAD "))?.slice(5);
    const flag = (name: string) => fields.some(field => field === name || field.startsWith(name + " "));
    return [{ listed: path.slice("worktree ".length), state: { branch, head: hash && !/^0+$/.test(hash) ? hash : null,
      locked: flag("locked"), prunable: flag("prunable") } satisfies GitWorktreeState }];
  });
}

export async function readGitWorktrees(location: string[], skipCreating = false) {
  const records = new Map<string, GitWorktreeState>();
  for (const { listed, state } of await worktreeRecords(location, skipCreating)) {
    records.set(await realpath(listed).catch(() => listed), state);
  }
  return records;
}

/** Check the canonical target without statting every unrelated checkout. */
export async function readGitWorktree(root: string) {
  const records = await worktreeRecords(["-C", root], false);
  const exact = records.find(record => record.listed === root);
  if (exact) return exact.state;
  // Keep support for Git registrations whose recorded directory uses an alias.
  for (const { listed, state } of records) {
    if (await realpath(listed).catch(() => listed) === root) return state;
  }
  return undefined;
}

export async function isDirty(path: string) {
  return (await git(["-C", path, "status", "--porcelain", "--untracked-files=normal"])).length > 0;
}

function isGitExitCode(error: unknown, exitCode: number): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as { code?: unknown; killed?: unknown; signal?: unknown };
  return err.code === exitCode && !err.killed && !err.signal;
}

async function gitRefExists(args: readonly string[], ref: string): Promise<boolean> {
  try {
    await git([...args, "show-ref", "--exists", "--", ref]);
    return true;
  } catch (error) {
    if (isGitExitCode(error, 2)) return false;
    throw error;
  }
}

async function outsideCheckout(root: string, directory: string) {
  let ancestor = directory;
  while (true) {
    try {
      const path = await realpath(ancestor);
      const rel = relative(root, join(path, relative(ancestor, directory)));
      if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep)) throw new RuntimeError("Runtime:WorktreeUnavailable");
      return;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT") || dirname(ancestor) === ancestor) throw error;
      ancestor = dirname(ancestor);
    }
  }
}

async function launchCheckoutConfig(args: string[]) {
  const workers = Math.min(16, availableParallelism());
  if (workers < 2) return [];
  try {
    await git([...args, "config", "--get", "checkout.workers"]);
    return []; // Respect the repository/user's explicit setting, including zero (auto).
  } catch (error) {
    if (!isGitExitCode(error, 1)) throw error;
    return ["-c", "checkout.workers=" + workers];
  }
}

async function createIsolation(root: string, base: string | { head: string }, baseDir: string, settings?: ServerSettings, outside = false, forLaunch = false) {
  const args = ["-C", root];
  if (typeof base === "string" && !await gitRefExists(args, "refs/heads/" + base)) throw new RuntimeError("Git:BranchNotFound");
  const uuid = randomUUID();
  const slug = new Date().toISOString().slice(0, 10).replaceAll("-", "") + "-" + uuid.slice(0, 6);
  const branch = "wl/" + slug;
  const parent = join(settings?.worktreesDirectory || join(baseDir, "worktrees"), basename(root));
  if (outside || typeof base !== "string") await outsideCheckout(root, parent);
  await mkdir(parent, { recursive: true });
  const path = join(await realpath(parent), slug);
  let start = typeof base === "string" ? "refs/heads/" + base : base.head;
  if (typeof base === "string" && settings?.newWorktreesStartFromOrigin) {
    const remote = "refs/remotes/origin/" + base;
    if (await gitRefExists(args, remote)) start = remote;
  }
  if (typeof base === "string" && outside) start = (await git([...args, "rev-parse", "--verify", start + "^{commit}"])).trim();
  const unlock = () => git([...args, "worktree", "unlock", "--", path]);
  const reason = "wl-create-" + uuid;
  const checkoutConfig = forLaunch ? await launchCheckoutConfig(args) : [];
  try {
    await measureRuntime("isolate_checkout", () =>
      git([...args, ...checkoutConfig, "worktree", "add", "--lock", "--reason", reason, "--no-track", "-b", branch, "--", path, start]));
  } catch (error) {
    if (outside || typeof base !== "string") {
      const records = await git([...args, "worktree", "list", "--porcelain", "-z"]);
      const fields = records.split("\0\0").map(record => record.split("\0"))
        .find(record => record[0] === "worktree " + path);
      if (fields?.includes("locked " + reason) && fields.includes("branch refs/heads/" + branch)) {
        console.warn("Isolation checkout failed; retained for recovery", path);
        await unlock();
      }
    }
    throw error;
  }
  return { path, branch, unlock, async rollback() {
    if (outside || typeof base !== "string") {
      const state = (await readGitWorktrees(args)).get(path);
      if (state?.head !== start || state.branch !== branch || await isDirty(path)) {
        await unlock();
        console.warn("Retained changed isolation worktree", path);
        return;
      }
      await unlock();
      await git([...args, "worktree", "remove", "--", path]);
      await git([...args, "update-ref", "-d", "refs/heads/" + branch, start]);
      return;
    }
    await unlock().catch(error => console.warn("Worktree rollback: unlock", error));
    await git([...args, "worktree", "remove", "--", path]).catch(error => console.warn("Worktree rollback", error));
    await git([...args, "branch", "-D", "--", branch]).catch(error => console.warn("Worktree rollback", error));
  } };
}

async function removeMergedBranch(root: string, branch: string) {
  const args = ["-C", root];
  const ref = "refs/heads/" + branch;
  const [tip, head] = await Promise.all([git([...args, "rev-parse", ref]), git([...args, "rev-parse", "HEAD"])]);
  const merged = await git([...args, "merge-tree", "--write-tree", "HEAD", ref]).catch(() => "");
  if (merged.trim() !== (await git([...args, "rev-parse", "HEAD^{tree}"])).trim()) return false;
  try { await git([...args, "branch", "-d", "--", branch]); }
  catch {
    if (await git([...args, "rev-parse", ref]) !== tip || await git([...args, "rev-parse", "HEAD"]) !== head) return false;
    await git([...args, "branch", "-D", "--", branch]);
  }
  return true;
}

export function workspaceGit(store: WorkspaceStore, inspectCheckout: (root: string, project: Project, mode: RuntimeMode) => Promise<GitWorktreeState | null>, settings?: () => ServerSettings, baseDir = runtimePaths().baseDir) {
  const unavailable = () => new RuntimeError("Runtime:WorktreeUnavailable");
  async function gitOverview(projectId: string) {
    const project = store.getProject(projectId);
    const state = await inspectCheckout(project.workspaceRoot, project, "read-only");
    // Only locally available branches can be used as worktree bases.
    const args = ["-C", project.workspaceRoot];
    const target = state ? (await git([...args, "for-each-ref", "--format=%(symref)", "refs/remotes/origin/HEAD"])).trim() : "";
    const name = target.startsWith("refs/remotes/origin/") ? target.slice("refs/remotes/origin/".length) : "";
    const defaultBranch = name && await gitRefExists(args, "refs/heads/" + name) ? name : null;
    return { ...(defaultBranch && { defaultBranch }), isGit: !!state, branch: state?.branch ?? null, head: state?.head ?? null,
      dirty: state !== null && await isDirty(project.workspaceRoot) };
  }
  async function listBranches(projectId: string, sync = false) {
    const project = store.getProject(projectId);
    const overview = await gitOverview(projectId);
    if (!overview.isGit) return { currentBranch: null, dirty: false, items: [] };
    const args = ["-C", project.workspaceRoot];
    const [refs, records] = await Promise.all([git([...args, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads"]), readGitWorktrees(args, true)]);
    const slots = store.listSlots(projectId);
    const occupied = new Map<string, string>();
    for (const [checkoutPath, state] of records) {
      if (checkoutPath === project.workspaceRoot || state.prunable) continue;
      let slot = slots.find(item => item.checkoutPath === checkoutPath);
      if (sync && !slot && project.status === "active") slot = store.registerSlot({ projectId, checkoutPath, readonly: false }, "wt-" + createHash("sha1").update(projectId + "\0" + checkoutPath).digest("hex"));
      if (slot && state.branch) occupied.set(state.branch, slot.id);
    }
    return { currentBranch: overview.branch, dirty: overview.dirty, items: refs.split("\n").filter(Boolean).map(name =>
      ({ name, isCurrent: name === overview.branch, occupiedSlotId: occupied.get(name) ?? null })) };
  }
  return {
    gitOverview, listBranches, syncBranches: (projectId: string) => listBranches(projectId, true),
    async isolateDelegation(projectId: string, root: string) {
      const project = store.getProject(projectId);
      if (project.status !== "active") throw unavailable();
      const head = (await inspectCheckout(root, project, "read-only"))?.head;
      if (!head) throw unavailable();
      const created = await createIsolation(root, { head }, baseDir, settings?.());
      return { ...created, head, projectId, worktreeId: randomUUID() };
    },
    async isolate(projectId: string, base: string, options?: { outside?: boolean; forLaunch?: true; newWorktreeId?: string | undefined }) {
      const project = store.getProject(projectId);
      if (project.status !== "active") throw new RuntimeError("Project:Archived");
      if (!await measureRuntime("isolate_source", () => inspectCheckout(project.workspaceRoot, project, "full-access")))
        throw new RuntimeError("Workspace:NotGitRepository");
      const created = await createIsolation(project.workspaceRoot, base, baseDir, settings?.(), options?.outside, options?.forLaunch);
      try {
        const slot = await measureRuntime("isolate_register", async () =>
          store.registerSlot({ projectId, checkoutPath: created.path, readonly: false }, options?.newWorktreeId));
        return { slot, unlock: created.unlock, async rollback() { await created.rollback(); store.deleteSlot(slot.id); } };
      } catch (error) { await created.rollback(); throw error; }
    },
    async forgetMissingWorktrees(projectId: string, ids: string[]) {
      const project = store.getProject(projectId);
      const root = project.workspaceRoot;
      if (project.status !== "active" || !project.repositoryIdentity || !await inspectCheckout(root, project, "full-access")) throw unavailable();
      const records = await readGitWorktrees(["-C", root]);
      const roots = new Set(store.listProjects().map(item => item.workspaceRoot));
      const requested = new Set(ids);
      let removed = 0;
      for (const slot of store.listSlots(projectId)) {
        const path = slot.checkoutPath;
        if (!requested.has(slot.id) || roots.has(path) || records.has(path)) continue;
        // Only absence is evidence. Keep inaccessible paths and dangling symlinks.
        const missing = await lstat(path).then(() => false, (error: NodeJS.ErrnoException) => error.code === "ENOENT");
        if (!missing) continue;
        try {
          store.requireCheckoutIdle(projectId, slot.id, path);
        } catch (error) {
          if (error instanceof RuntimeError && error.code === "Workspace:Busy") continue;
          throw error;
        }
        store.deleteSlot(slot.id);
        removed++;
      }
      return { removed };
    },
    async removeWorktree(projectId: string, id: string, body: { force: boolean; deleteMergedBranch: boolean }) {
      const project = store.getProject(projectId);
      const root = project.workspaceRoot;
      const slot = store.listSlots(projectId).find(item => item.id === id);
      if (!slot || store.listProjects().some(p => p.workspaceRoot === slot.checkoutPath) || project.status !== "active" || slot.checkoutPath === root || !await inspectCheckout(root, project, "full-access")) throw unavailable();
      const args = ["-C", root];
      const state = (await readGitWorktrees(args)).get(slot.checkoutPath);
      store.requireCheckoutIdle(projectId, id, slot.checkoutPath);
      if (state?.locked) throw unavailable();
      const missing = await lstat(slot.checkoutPath).then(() => false, (e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return true; throw e; });
      if (missing) {
        if (state) await git([...args, "worktree", "remove", "--", slot.checkoutPath]);
      }
      else {
        if (!state || !await inspectCheckout(slot.checkoutPath, project, "full-access")) throw unavailable();
        if (!body.force && await isDirty(slot.checkoutPath)) throw new RuntimeError("Git:DirtyWorkingTree");
        store.requireCheckoutIdle(projectId, id, slot.checkoutPath);
        await git([...args, "worktree", "remove", ...(body.force ? ["--force"] : []), "--", slot.checkoutPath]);
      }
      store.deleteSlot(id);
      if (!body.deleteMergedBranch || !state?.branch || state.branch === (await gitOverview(projectId)).branch) return { branchDeleted: false };
      const branchDeleted = await removeMergedBranch(root, state.branch);
      return { branchDeleted, ...(!branchDeleted && { branchPreservedReason: "unmerged" as const }) };
    },
    async checkoutBranch(projectId: string, { branch, create }: { branch: string; create?: boolean }) {
      const project = store.getProject(projectId);
      if (project.status !== "active" || !project.repositoryIdentity) throw unavailable();
      store.requireCheckoutIdle(projectId, null, project.workspaceRoot);
      const { items, dirty } = await listBranches(projectId);
      const existing = items.find(item => item.name === branch);
      if (existing?.occupiedSlotId) throw new RuntimeError("Git:BranchOccupied");
      if (!create && dirty) throw new RuntimeError("Git:DirtyWorkingTree");
      if (branch.startsWith("-") || branch.includes("\0") || (create ? !!existing : !existing)) throw new RuntimeError("Git:InvalidBranch");
      const args = ["-C", project.workspaceRoot];
      await git([...args, "check-ref-format", "refs/heads/" + branch]).catch(() => { throw new RuntimeError("Git:InvalidBranch"); });
      store.requireCheckoutIdle(projectId, null, project.workspaceRoot);
      await git([...args, "checkout", ...(create ? ["-b", branch] : [branch, "--"])]);
      return gitOverview(projectId);
    },
  };
}
