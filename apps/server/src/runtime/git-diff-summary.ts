import { isAbsolute, posix } from "node:path";
import { baseGitEnv } from "./git-env.ts";
import { runDiffSummarySchema } from "@workloom/contracts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ORPCError } from "@orpc/server";
import type { DiffFileStat, DiffQuery, RunDiffSummary } from "@workloom/contracts";
import { openWorkspaceFile } from "./workspace-file-guard.ts";

const exec = promisify(execFile);
export const MiB = 1024 * 1024;
const diffGitEnv = { ...baseGitEnv(process.env), GIT_LITERAL_PATHSPECS: "1" };

export async function git(root: string, args: string[], maxBuffer = 32 * MiB, signal?: AbortSignal) {
  return (await exec("git", ["-c", "core.fsmonitor=false", "-C", root, ...args], { env: diffGitEnv, signal, timeout: 10000, maxBuffer })).stdout;
}

export type CheckpointFileResult =
  | { readonly kind: "ready"; readonly path: string; readonly data: Buffer; readonly sizeBytes: number }
  | { readonly kind: "not_found" | "not_git" | "too_large" | "forbidden" };

function normalizeSnapshotPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes("\0") || isAbsolute(rawPath)) return null;
  const slashPath = rawPath.replaceAll("\\", "/");
  if (/^[a-z]:/i.test(slashPath) || slashPath.startsWith("/")) return null;
  const normalized = posix.normalize(slashPath).replace(/^(?:\.\/)+/, "");
  if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith("../")) return null;
  if (normalized.split("/").some(seg => !seg || seg === "." || seg === ".." || seg.toLowerCase() === ".git")) return null;
  return normalized;
}

export async function readCheckpointFile(
  root: string | undefined,
  threadId: string,
  runId: string,
  rawPath: string,
  maxBytes: number,
  phase: "before" | "after" = "after",
  signal?: AbortSignal,
): Promise<CheckpointFileResult> {
  const prefix = checkpointPrefix(threadId, runId);
  if (!prefix) return { kind: "not_found" };
  const relPath = normalizeSnapshotPath(rawPath);
  if (!relPath) return { kind: "forbidden" };
  if (!root || !await isRepo(root)) return { kind: "not_git" };
  const commit = await git(root, ["rev-parse", "--verify", `${prefix}/${phase}^{commit}`], MiB, signal)
    .then(s => s.trim(), () => "");
  if (!commit) return { kind: "not_found" };
  const objectSpec = `${commit}:${relPath}`;
  const kind = await git(root, ["cat-file", "-t", objectSpec], MiB, signal)
    .then(s => s.trim(), () => "");
  if (kind !== "blob") return { kind: "not_found" };
  const sizeText = await git(root, ["cat-file", "-s", objectSpec], MiB, signal)
    .then(s => s.trim(), () => "");
  const sizeBytes = Number(sizeText);
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return { kind: "not_found" };
  if (sizeBytes > maxBytes) return { kind: "too_large" };
  const { stdout } = await exec("git", ["-c", "core.fsmonitor=false", "-C", root, "cat-file", "blob", objectSpec], {
    env: diffGitEnv,
    encoding: "buffer",
    signal,
    timeout: 10000,
    maxBuffer: Math.max(maxBytes + 1024, MiB),
  });
  return { kind: "ready", path: relPath, data: stdout, sizeBytes: stdout.byteLength };
}

export function checkpointPrefix(threadId?: string, runId?: string) {
  const valid = (id?: string) => id && /^[a-zA-Z0-9_-]{1,160}$/.test(id);
  return valid(threadId) && valid(runId) ? `refs/workloom/checkpoints/${threadId}/${runId}` : undefined;
}

export async function range(root: string, query: DiffQuery, threadId?: string) {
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

export function paths(path?: string) {
  if (!path) return ["--", "."];
  if (path.split(/[\\/]/).some(p => !p || p === ".." || p === "." || p.toLowerCase() === ".git") || path.includes("\0")) throw new ORPCError("FORBIDDEN");
  return ["--", path];
}

export async function readNew(root: string, path: string, limit: number) {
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

export async function isRepo(root?: string) {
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
  return summarizeRange(root, query, refs, signal);
}

export async function summarizeRange(root: string, query: DiffQuery, refs: string[], signal?: AbortSignal) {
  const specs = paths(query.path);
  const working = query.scope === "working";
  const files = new Map<string, DiffFileStat>();
  if (query.scope === "turn" && refs[0] === refs[1]) return summaryResult(query, refs, files);
  const entries = (await git(root, working ? ["status", "--porcelain=v1", "-z", "-unormal", ...specs]
    : ["diff", "--name-status", "-z", ...refs, ...specs], undefined, signal)).split("\0");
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
  return summaryResult(query, refs, files);
}

function summaryResult(query: DiffQuery, refs: string[], files: Map<string, DiffFileStat>) {
  const list = [...files.values()];
  const summary: RunDiffSummary = { source: query.scope === "turn" ? "checkpoint" : "git-working",
    ...(query.scope === "turn" && query.runId && { runId: query.runId, baseRef: refs[0]!, headRef: refs[1]! }), files: list.slice(0, 200), total: {
    fileCount: files.size, truncated: files.size > 200,
    ...(list.every(f => f.additions !== undefined) ? { additions: list.reduce((s, f) => s + f.additions!, 0) } : {}),
    ...(list.every(f => f.deletions !== undefined) ? { deletions: list.reduce((s, f) => s + f.deletions!, 0) } : {}),
  } };
  return { kind: "ready" as const, summary };
}

