import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { WorkspaceStore } from "../shared/ports/runtime-stores.ts";
import { git, readGitWorktrees, type workspaceGit } from "./workspace-git.ts";

const exec = promisify(execFile);
const day = 24 * 60 * 60 * 1000;
const oid = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const receipt = z.strictObject({
  projectId: z.string(), worktreeId: z.uuid(), path: z.string(), parent: z.string(),
  target: z.string(), branch: z.string(), base: oid, identity: z.string(),
  retained: z.enum(["merge_or_lock", "in_use", "changed_files", "open_handles", "checkout_busy", "changed_during_review"]).optional(),
  merged: z.strictObject({ head: oid, observed: z.number().int().positive() }).optional(),
});
type Receipt = z.infer<typeof receipt>;
type Isolation = ReturnType<typeof workspaceGit>["isolateDelegation"];

async function identity(path: string) {
  const stat = await lstat(path, { bigint: true });
  if (!stat.isDirectory() || await realpath(path) !== path) throw Error("Checkout replaced");
  return [stat.dev, stat.ino, stat.birthtimeNs].join(":");
}

async function unused(path: string) {
  try {
    await exec("lsof", ["-nP", "-Fp", "+D", path], { timeout: 10000 });
    return false;
  } catch (error) {
    const result = error as { code?: number; stdout?: string; stderr?: string };
    // Unrelated mount warnings do not affect observation of this directory.
    return result.code === 1 && result.stdout === "" && result.stderr?.replace(
      /lsof: WARNING: can't stat\(\) \S+ file system (\/[^\n]+)\n\s*Output information may be incomplete\.\n/g,
      (warning, mount: string) => (path + "/").startsWith(mount + "/") || (mount + "/").startsWith(path + "/") ? warning : "") === "";
  }
}

async function clean(path: string, observed: number) {
  const args = ["-C", path];
  if (await git([...args, "status", "--porcelain=v1", "-z", "--ignored", "--untracked-files=all", "--ignore-submodules=none"])) return false;
  // Index flags can hide changes. A checkout written after merge is not disposable
  // even if a later edit restored the original contents.
  const files = (await git([...args, "ls-files", "-v", "-z"])).split("\0").filter(Boolean);
  if (files.some(file => !file.startsWith("H "))) return false;
  const expected = new Set(files.map(file => file.slice(2)));
  for (const entry of await readdir(path, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    const relative = file.slice(path.length + 1);
    if (relative === ".git") continue;
    if (!entry.isDirectory() && !expected.delete(relative)) return false;
    if ((await lstat(file)).ctimeMs > observed) return false;
  }
  return !expected.size && (await lstat(path)).ctimeMs <= observed;
}

export function delegationRetention(
  stateDir: string, store: WorkspaceStore, isolate: Isolation,
  exclusive: (action: () => Promise<void>) => Promise<boolean>,
  idle: (threadId: string, path: string) => boolean,
) {
  const directory = join(stateDir, "delegation-retention");
  const record = (id: string) => join(directory, id + ".json");
  async function save(item: Receipt) {
    const file = record(item.worktreeId);
    await writeFile(file + ".tmp", JSON.stringify(item), { mode: 0o600, flush: true });
    await rename(file + ".tmp", file);
  }

  // Only admission of a new isolated member grants ownership. Never infer
  // ownership from a checkout name, a discovered slot, or an old conversation.
  const create: Isolation = async (projectId, parent) => {
    const created = await isolate(projectId, parent);
    return { ...created, async unlock() {
      const result = await created.unlock();
      try {
        const target = (await readGitWorktrees(["-C", parent])).get(parent)?.branch;
        if (!target) return result;
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await save({ projectId, parent, target, path: created.path, worktreeId: created.worktreeId,
          branch: created.branch, base: created.head, identity: await identity(created.path) });
      } catch (error) { console.warn("Retaining unregistered delegation checkout", created.path, error); }
      return result;
    } };
  };

  async function mergedHead(item: Receipt) {
    const { path, parent, branch, projectId } = item;
    const project = store.getProject(projectId);
    if (project.status !== "active" || !project.repositoryIdentity || parent === path ||
        branch !== "wl/" + basename(path) || await identity(path) !== item.identity ||
        await realpath(parent) !== parent) return;
    const args = ["-C", parent];
    const records = await readGitWorktrees(args);
    const target = records.get(parent), child = records.get(path);
    if (!target?.head || target.branch !== item.target || target.prunable || !child?.head ||
        child.head === item.base || child.branch !== branch || child.locked || child.prunable) return;
    for (const cwd of [path, parent]) {
      const common = (await git(["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"])).trimEnd();
      if (await realpath(common) !== project.repositoryIdentity) return;
    }
    // A fresh checkout already shares its base with the parent. Require a
    // distinct descendant and proof that the original target contains it.
    for (const [from, to] of [[item.base, child.head], [child.head, target.head]] as const) {
      try { await git([...args, "--no-replace-objects", "merge-base", "--is-ancestor", from, to]); }
      catch (error) {
        if (error instanceof Error && "code" in error && error.code === 1) return;
        throw error;
      }
    }
    return child.head;
  }

  function released(item: Receipt) {
    const { projectId, worktreeId, path } = item;
    const thread = store.releasedDelegation(projectId, worktreeId, path);
    if (!thread || !idle(thread, path)) return false;
    store.requireCheckoutIdle(projectId, worktreeId, path);
    return !store.listProjects().some(p => p.workspaceRoot === path || p.workspaceRoot.startsWith(path + sep));
  }

  async function review(item: Receipt) {
    const { worktreeId, path, parent, merged } = item;
    if (!store.listSlots(item.projectId).some(slot => slot.id === worktreeId && slot.checkoutPath === path)) {
      await unlink(record(worktreeId));
      return;
    }
    if (merged && Date.now() - merged.observed < day) return;
    const head = await mergedHead(item);
    if (!merged) {
      if (head) await save({ ...item, merged: { head, observed: Date.now() } });
      return;
    }
    const retain = async (reason: NonNullable<Receipt["retained"]>) => {
      if (item.retained !== reason) await save({ ...item, retained: reason });
    };
    if (head !== merged.head) return retain("merge_or_lock");
    if (!released(item)) return retain("in_use");
    if (!await clean(path, merged.observed)) return retain("changed_files");
    if (!await unused(path)) return retain("open_handles");
    const acquired = await exclusive(async () => {
      if (!await clean(path, merged.observed) || await mergedHead(item) !== head || !released(item))
        return retain("changed_during_review");
      await git(["-C", parent, "worktree", "remove", "--", path]);
      store.deleteSlot(worktreeId);
      await unlink(record(worktreeId));
      console.info("Released merged delegation checkout", worktreeId, head);
    });
    if (!acquired) await retain("checkout_busy");
  }

  async function sweep() {
    const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const name of files) {
      if (!name.endsWith(".json")) continue;
      try {
        const item = receipt.parse(JSON.parse(await readFile(join(directory, name), "utf8")));
        if (name !== item.worktreeId + ".json" || dirname(item.path) === item.path) continue;
        await review(item);
      } catch (error) { console.warn("Retained delegation checkout", name, error); }
    }
  }
  return { isolate: create, sweep };
}
