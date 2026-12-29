import { readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import type { DirectoryBrowseEntry, DirectoryBrowseResult } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";

const SYMLINK_STAT_TIMEOUT_MS = 1_000;
const MAX_PENDING_SYMLINK_STATS = 2;

/**
 * Shared across all concurrent browse requests so timed-out slow mounts
 * cannot accumulate unbounded libuv stat workers. Decremented only when
 * the underlying fs.stat promise settles.
 */
let pendingSymlinkStats = 0;

function isWindowsAbsolutePath(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\\\");
}

export function expandHomePath(raw: string): string {
  if (raw.includes("\0")) throw new RuntimeError("Workspace:InvalidPath");
  const trimmed = raw.trim();
  if (!trimmed) throw new RuntimeError("Workspace:InvalidPath");
  if (process.platform !== "win32" && isWindowsAbsolutePath(trimmed)) {
    throw new RuntimeError("Workspace:InvalidPath");
  }
  const home = homedir();
  if (trimmed === "~") return home;
  if (trimmed.startsWith("~/") || (process.platform === "win32" && trimmed.startsWith("~\\"))) {
    return join(home, trimmed.slice(2));
  }
  if (!isAbsolute(trimmed)) throw new RuntimeError("Workspace:InvalidPath");
  return trimmed;
}

async function resolveProjectsRoot(home: string): Promise<string> {
  for (const candidate of ["Workspaces", "Projects"]) {
    const target = join(home, candidate);
    try {
      if ((await stat(target)).isDirectory()) return target;
    } catch {
      // ignore missing candidate
    }
  }
  return home;
}

async function probeSymlinkDirectory(candidate: DirectoryBrowseEntry): Promise<"dir" | "not-dir" | "skipped"> {
  if (pendingSymlinkStats >= MAX_PENDING_SYMLINK_STATS) return "skipped";
  pendingSymlinkStats += 1;
  const statPromise = stat(candidate.fullPath)
    .then(
      stats => (stats.isDirectory() ? "dir" as const : "not-dir" as const),
      () => "not-dir" as const,
    )
    .finally(() => {
      pendingSymlinkStats -= 1;
    });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<"skipped">(resolveTimeout => {
      timer = setTimeout(() => resolveTimeout("skipped"), SYMLINK_STAT_TIMEOUT_MS);
    });
    return await Promise.race([statPromise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function errorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

export async function browseDirectories(rawPath?: string, signal?: AbortSignal): Promise<DirectoryBrowseResult> {
  const home = homedir();
  const separator: "/" | "\\" = sep === "\\" ? "\\" : "/";
  const projectsRoot = await resolveProjectsRoot(home);
  const target = rawPath && rawPath.trim() ? resolve(expandHomePath(rawPath)) : resolve(home);
  const parent = dirname(target);
  const parentPath = parent === target ? null : parent;
  const base = { currentPath: target, parentPath, separator, defaultRoot: home, projectsRoot };

  let targetStats;
  try {
    targetStats = await stat(target);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT") return { ...base, status: "missing", entries: [] };
    if (code === "ENOTDIR") return { ...base, status: "notDirectory", entries: [] };
    if (code === "EACCES" || code === "EPERM") return { ...base, status: "unreadable", entries: [] };
    throw error;
  }

  if (!targetStats.isDirectory()) {
    return { ...base, status: "notDirectory", entries: [] };
  }

  let dirents;
  try {
    dirents = await readdir(target, { withFileTypes: true });
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT") return { ...base, status: "missing", entries: [] };
    if (code === "ENOTDIR") return { ...base, status: "notDirectory", entries: [] };
    if (code === "EACCES" || code === "EPERM") return { ...base, status: "unreadable", entries: [] };
    throw error;
  }

  const canonicalPath = await realpath(target).catch(() => target);
  const entries: DirectoryBrowseEntry[] = [];
  const symlinks: DirectoryBrowseEntry[] = [];

  for (const dirent of dirents) {
    const fullPath = join(target, dirent.name);
    if (dirent.isDirectory()) {
      entries.push({ name: dirent.name, fullPath });
    } else if (dirent.isSymbolicLink()) {
      symlinks.push({ name: dirent.name, fullPath });
    }
  }

  let incomplete = false;
  for (const candidate of symlinks) {
    if (signal?.aborted) {
      incomplete = true;
      break;
    }
    const outcome = await probeSymlinkDirectory(candidate);
    if (outcome === "dir") entries.push(candidate);
    else if (outcome === "skipped") incomplete = true;
  }

  entries.sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));

  return {
    ...base,
    status: "ready",
    canonicalPath,
    entries,
    ...(incomplete ? { incomplete: true } : {}),
  };
}
