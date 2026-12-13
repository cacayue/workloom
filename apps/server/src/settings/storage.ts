import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";
import type { SettingsSnapshot } from "@workloom/contracts";

type Entry = SettingsSnapshot["storage"][number];
type Scan = { value: Entry; ino: number; modified: number; expires: number };

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

// Stream directory entries, never following symlinks into other workspaces.
async function directoryBytes(path: string): Promise<number> {
  let bytes = 0;
  for await (const item of await opendir(path)) {
    const child = join(path, item.name);
    try {
      const stat = await lstat(child);
      if (stat.isFile()) bytes += stat.size;
      else if (stat.isDirectory()) bytes += await directoryBytes(child);
    } catch (error) {
      // A disappearing child does not mean the storage directory is missing.
      if (!missing(error)) throw error;
    }
  }
  return bytes;
}

export function makeStorageCache() {
  const scans = new Map<Entry["id"], Scan>();
  return async function measure(id: Entry["id"], path: string, refresh: boolean): Promise<Entry> {
    let stat;
    try { stat = await lstat(path); }
    catch (error) {
      scans.delete(id);
      return { id, path, bytes: null, status: missing(error) ? "missing" : "unavailable" };
    }
    if (stat.isFile()) return { id, path, bytes: stat.size, status: "ready" };
    if (!stat.isDirectory()) return { id, path, bytes: null, status: "unavailable" };

    const cached = scans.get(id);
    if (cached?.value.path === path && cached.ino === stat.ino) {
      if (cached.value.status === "measuring") return cached.value;
      if (!refresh && cached.modified === stat.mtimeMs && cached.expires > Date.now()) return cached.value;
    }
    const scan: Scan = {
      value: { id, path, status: "measuring", bytes: null },
      ino: stat.ino, modified: stat.mtimeMs, expires: 0,
    };
    scans.set(id, scan);
    void directoryBytes(path).then(
      bytes => {
        scan.value = { id, path, status: "ready", bytes };
        scan.expires = Date.now() + 30_000;
      },
      error => {
        scan.value = { id, path, status: missing(error) ? "missing" : "unavailable", bytes: null };
        scan.expires = Date.now() + 30_000;
      },
    );
    return scan.value;
  };
}
