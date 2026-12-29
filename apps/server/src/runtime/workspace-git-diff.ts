import type { DiffPatchResponse, DiffQuery } from "@workloom/contracts";
import { git, isRepo, MiB, paths, range, readNew } from "./git-diff-summary.ts";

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
    const readPatch = () => git(root, ["diff", "-M", "--no-ext-diff", "--no-textconv", ...refs, ...specs], 5 * MiB);
    let patch = await readPatch();
    // A destination-only pathspec hides the source from Git's rename detection.
    if (path && /^new file mode /m.test(patch)) {
      const renames = (await git(root, ["diff", "-M", "--name-status", "--diff-filter=R", "-z", ...refs, "--", "."])).split("\0");
      for (let i = 0; i + 2 < renames.length; i += 3) {
        if (renames[i + 2] !== path) continue;
        specs.push(...paths(renames[i + 1]).slice(1));
        patch = await readPatch();
        break;
      }
    }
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
