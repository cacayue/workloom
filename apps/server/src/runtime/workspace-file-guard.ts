import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { ORPCError } from "@orpc/server";

export function openReadOnly(file: string) {
  return open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
}

export function hasGitMetadata(path: string) {
  return path.split(sep).some(segment => segment.toLowerCase() === ".git");
}

function inside(root: string, file: string) {
  const child = relative(root, file);
  if (child === ".." || child.startsWith(".." + sep) || isAbsolute(child)) throw new ORPCError("FORBIDDEN");
  if (hasGitMetadata(child)) throw new ORPCError("FORBIDDEN");
  return child;
}

export async function openWorkspaceFile(bound: string, path: string, image = false) {
  if (!path || path.includes("\0") || hasGitMetadata(path)) throw new ORPCError("FORBIDDEN");
  const root = await realpath(bound);
  const candidate = resolve(bound, path);
  if (!image) inside(resolve(bound), candidate);
  const file = await realpath(candidate);
  const child = inside(root, file);
  if (image && !child) throw new ORPCError("FORBIDDEN");
  const handle = await openReadOnly(file);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new ORPCError("NOT_FOUND");
    if (process.platform === "linux" && await realpath(`/proc/self/fd/${handle.fd}`) !== file) throw new ORPCError("FORBIDDEN");
    if (await realpath(file) !== file) throw new ORPCError("FORBIDDEN");
    const current = await stat(file);
    if (current.ino !== info.ino || current.dev !== info.dev) throw new ORPCError("FORBIDDEN");
    return { handle, info, path: child, canonicalPath: file };
  } catch (error) {
    await handle.close();
    throw error;
  }
}
