import { runDiffSummarySchema } from "@workloom/contracts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ORPCError } from "@orpc/server";
import type { DiffFileStat, DiffPatchResponse, DiffQuery, RunDiffSummary } from "@workloom/contracts";
import { openWorkspaceFile } from "./workspace-file-guard.ts";

const exec = promisify(execFile);
const MiB = 1024 * 1024;
export const diffGitEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith("GIT_"))),
  GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C", GIT_LITERAL_PATHSPECS: "1" };

async function git(root: string, args: string[], maxBuffer = 32 * MiB, signal?: AbortSignal) {
  return (await exec("git", ["-c", "core.fsmonitor=false", "-C", root, ...args], { env: diffGitEnv, signal, timeout: 10000, maxBuffer })).stdout;
}

export function checkpointPrefix(threadId?: string, runId?: string) {
  const valid = (id?: string) => id && /^[a-zA-Z0-9_-]{1,160}$/.test(id);
  return valid(threadId) && valid(runId) ? `refs/workloom/checkpoints/${threadId}/${runId}` : undefined;
}

async function range(root: string, query: DiffQuery, threadId?: string) {
  if (query.scope === "turn") {
    const prefix = checkpointPrefix(threadId, query.runId);
    if (!prefix) return null;
    const refs = await Promise.all(["before", "after"].map(phase =>
      git(root, ["rev-parse", "--verify", prefix + "/" + phase + "^{commit}"]).then(s => s.trim(), () => "")));
    return refs.every(Boolean) ? refs : null;
  }
  if (query.scope === "working") return await git(root, ["rev-parse", "--verify", "HEAD"]).then(() => ["HEAD"], () => ["--cached"]);
  const remote = await git(root, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]).catch(() => "");
  for (const ref of [remote.trim(), "refs/heads/main", "refs/heads/master"].filter(Boolean)) {
    const base = await git(root, ["merge-base", ref, "HEAD"]).catch(() => "");
    if (base) return [base.trim(), "HEAD"];
  }
  return null;
}

function status(code: string): DiffFileStat["status"] {
  if (code.includes("R")) return "renamed";
  if (code.includes("D")) return "deleted";
  if (code.includes("A")) return "added";
  return code === "??" ? "untracked" : "modified";
}

function paths(path?: string) {
  if (!path) return ["--", "."];
  if (path.split(/[\\/]/).some(p => !p || p === ".." || p === "." || p.toLowerCase() === ".git") || path.includes("\0")) throw new ORPCError("FORBIDDEN");
  return ["--", path];
}

async function readNew(root: string, path: string, limit: number) {
  const { handle, info } = await openWorkspaceFile(root, path);
  try {
    if (info.size > limit) return;
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset <= info.size) return buffer.subarray(0, offset);
  } finally { await handle.close(); }
}

async function isRepo(root?: string) {
  return root && await git(root, ["rev-parse", "--show-prefix"]).then(s => s === "\n", e => {
    if (String(e.stderr).includes("not a git repository")) return false;
    throw e;
  });
}

export async function gitDiffSummary(root: string | undefined, query: DiffQuery, threadId?: string, signal?: AbortSignal) {
  if (!root || !await isRepo(root)) return { kind: "not_git" as const };
  const prefix = query.scope === "turn" && !query.path && checkpointPrefix(threadId, query.runId);
  if (prefix) {
    const data = await git(root, ["cat-file", "blob", prefix + "/summary"], MiB, signal).catch(() => "");
    if (data) {
      const summary = runDiffSummarySchema.parse(JSON.parse(data));
      return { kind: "ready" as const, summary };
    }
  }
  const refs = await range(root, query, threadId);
  if (!refs) return { kind: "unavailable" as const };
  const specs = paths(query.path);
  const working = query.scope === "working";
  const entries = (await git(root, working ? ["status", "--porcelain=v1", "-z", "-unormal", ...specs]
    : ["diff", "--name-status", "-z", ...refs, ...specs], undefined, signal)).split("\0");
  const files = new Map<string, DiffFileStat>();
  for (let i = 0; entries[i]; i++) {
    const entry = entries[i]!;
    const code = working ? entry.slice(0, 2) : entry;
    let path = working ? entry.slice(3) : entries[++i]!;
    let oldPath: string | undefined;
    if (/[RC]/.test(code)) {
      if (working) oldPath = entries[++i]!;
      else { oldPath = path; path = entries[++i]!; }
    }
    files.set(path, { path, status: status(code), ...(oldPath ? { oldPath } : {}) });
  }
  if (working && [...files.keys()].some(p => p.endsWith("/"))) {
    for (const p of files.keys()) if (p.endsWith("/")) files.delete(p);
    for (const path of (await git(root, ["ls-files", "--others", "--exclude-standard", "-z", ...specs])).split("\0").filter(Boolean)) files.set(path, { path, status: "untracked" });
  }
  const stats = (await git(root, ["diff", "--no-ext-diff", "--no-textconv", "--numstat", "-z", ...refs, ...specs], undefined, signal)).split("\0");
  for (let i = 0; stats[i]; i++) {
    const match = /^([^\t]+)\t([^\t]+)\t([\s\S]*)$/.exec(stats[i]!)!;
    let path = match[3]!;
    if (!path) { i += 2; path = stats[i]!; }
    const file = files.get(path);
    if (file) Object.assign(file, match[1] === "-" ? { isBinary: true } : { additions: Number(match[1]), deletions: Number(match[2]) });
  }
  if (files.size <= 1000) for (const file of files.values()) {
    if (file.status !== "untracked") continue;
    const data = await readNew(root, file.path, MiB).catch(() => undefined);
    if (data) Object.assign(file, data.includes(0) ? { isBinary: true } : { additions: data.length ? data.toString().split("\n").length - Number(data.at(-1) === 10) : 0, deletions: 0 });
  }
  const list = [...files.values()];
  const summary: RunDiffSummary = { source: query.scope === "turn" ? "checkpoint" : "git-working",
    ...(query.scope === "turn" && query.runId && { runId: query.runId, baseRef: refs[0]!, headRef: refs[1]! }), files: list.slice(0, 200), total: {
    fileCount: files.size, truncated: files.size > 200,
    ...(list.every(f => f.additions !== undefined) ? { additions: list.reduce((s, f) => s + f.additions!, 0) } : {}),
    ...(list.every(f => f.deletions !== undefined) ? { deletions: list.reduce((s, f) => s + f.deletions!, 0) } : {}),
  } };
  return { kind: "ready" as const, summary };
}

export async function gitDiffPatch(root: string | undefined, query: DiffQuery, threadId?: string): Promise<DiffPatchResponse> {
  const path = query.path ?? "";
  const specs = paths(query.path);
  if (!root || !await isRepo(root)) return { path, skipReason: "not_git" };
  const refs = await range(root, query, threadId);
  if (!refs) return { path, skipReason: "not_found" };
  try {
    const newPaths = query.scope === "working"
      ? (await git(root, ["ls-files", "--others", "--exclude-standard", "-z", ...specs])).split("\0").filter(Boolean) : [];
    if (path && newPaths.includes(path)) return newFilePatch(root, path);
    let patch = await git(root, ["diff", "--no-ext-diff", "--no-textconv", ...refs, ...specs], 5 * MiB);
    if (patch.includes("\0") || /^Binary files /m.test(patch)) return { path, skipReason: "binary" };
    if (!path) {
      if (newPaths.length > 1000) return { path, skipReason: "too_large" };
      let bytes = Buffer.byteLength(patch);
      for (const file of newPaths) {
        const part = await newFilePatch(root, file);
        if (part.skipReason) return { path, skipReason: part.skipReason };
        bytes += Buffer.byteLength(part.patch!);
        if (bytes > 5 * MiB) return { path, skipReason: "too_large" };
        patch += part.patch;
      }
    }
    return path && !patch ? { path, skipReason: "not_found" } : { path, patch };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return { path, skipReason: "too_large" };
    throw error;
  }
}

async function newFilePatch(root: string, path: string): Promise<DiffPatchResponse> {
  const data = await readNew(root, path, 5 * MiB);
  if (!data) return { path, skipReason: "too_large" };
  if (data.includes(0)) return { path, skipReason: "binary" };
  let count = data.length && data.at(-1) !== 10 ? 1 : 0;
  for (const byte of data) if (byte === 10) count++;
  if (data.length + count > 5 * MiB) return { path, skipReason: "too_large" };
  const body = data.toString().replace(/\n$/, "").replaceAll("\n", "\n+");
  const patch = "--- /dev/null\n+++ b/" + path + "\n" + (count ? "@@ -0,0 +1," + count + " @@\n+" + body + "\n" +
    (data.at(-1) === 10 ? "" : "\\ No newline at end of file\n") : "");
  return Buffer.byteLength(patch) > 5 * MiB ? { path, skipReason: "too_large" } : { path, status: "untracked", patch };
}
