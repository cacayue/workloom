import type { ThreadToolCall } from "@workloom/contracts";
import { isDeepStrictEqual, promisify } from "node:util";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, open, realpath, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { baseGitEnv } from "./git-env.ts";
import { git, range } from "./git-diff-summary.ts";

export async function rewindFiles(root: string, threadId: string, ids: string[], edits: () => Promise<readonly ThreadToolCall[]>) {
  let before = "", after = "";
  for (const runId of ids) {
    const refs = await range(root, { scope: "turn", runId }, threadId);
    if (!refs) return;
    if (after && await git(root, ["diff", "--no-ext-diff", "--name-only", after, refs[0]!])) return;
    before ||= refs[0]!;
    after = refs[1]!;
  }
  const diff = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames"];
  const files = (await git(root, [...diff, "--name-only", "-z", after, before])).split("\0").filter(Boolean);
  if (!files.length || files.length > 200 || files.some(path => path.includes("�"))) return;
  // A checkout checkpoint also captures edits made outside Codex. Native file
  // records stay transient; never archive their paths or diff text in SQLite.
  const calls = await edits();
  const entries: Entry[] = [];
  let bytes = 0;
  for (const file of files) {
    const matching = calls.filter(call => call.detail?.files?.some(entry => resolve(root, entry.path) === resolve(root, file)));
    if (!matching.length) return;
    const patch = await git(root, [...diff, "--unified=0", before, after, "--", file]);
    if (!matchesEdits(patch, matching)) return;
    const path = resolve(root, file);
    const blob = async (ref: string) => (await promisify(execFile)("git",
      ["-C", root, "cat-file", "blob", ref + ":" + file],
      { env: baseGitEnv(process.env), encoding: "buffer", timeout: 10000, maxBuffer: 32 * 1024 * 1024 })).stdout;
    const original = patch.includes("\nnew file mode ") ? null : await blob(before);
    const current = patch.includes("\ndeleted file mode ") ? null : await blob(after);
    bytes += (original?.length ?? 0) + (current?.length ?? 0);
    if (bytes > 32 * 1024 * 1024) return;
    entries.push({ path, original, current, executable: /^index .* 100755$/m.test(patch) });
  }
  const unchanged = async () => {
    for (const entry of entries) if (!await checkOrRestore(entry, false)) return false;
    return true;
  };
  return { files, conflict: !await unchanged(), restore: async () => {
    if (!await unchanged()) return false;
    for (const entry of entries) if (!await checkOrRestore(entry, true)) return false;
    return true;
  } };
}

interface Entry {
  path: string;
  original: Buffer | null;
  current: Buffer | null;
  executable: boolean;
}

// Git apply recreates files under the process umask. Keep the existing inode
// (including owner, ACLs and permissions); never follow links or write aliases.
async function checkOrRestore({ path, original, current, executable }: Entry, write: boolean) {
  if (await realpath(dirname(path)) !== dirname(path)) return false;
  if (!current) {
    const present = await lstat(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (present || !original) return false;
    if (write) await writeFile(path, original, { flag: "wx", mode: 0o600 });
    return true;
  }
  if (!(await lstat(path)).isFile()) return false;
  const flags = write && original ? constants.O_RDWR : constants.O_RDONLY;
  const file = await open(path, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== current.length ||
      Boolean(stat.mode & 0o100) !== executable || (stat.mode & 0o7000) ||
      !(await file.readFile()).equals(current)) return false;
    if (!write) return true;
    const live = await lstat(path);
    if (live.ino !== stat.ino || live.dev !== stat.dev || live.ctimeMs !== stat.ctimeMs) return false;
    if (!original) await unlink(path);
    else {
      let offset = 0;
      while (offset < original.length) {
        const { bytesWritten } = await file.write(original, offset, original.length - offset, offset);
        if (!bytesWritten) return false;
        offset += bytesWritten;
      }
      await file.truncate(original.length);
    }
    return true;
  } finally { await file.close(); }
}

// Compare absolute old/new line positions as well as content. A matching pair
// of +/- lines elsewhere in the same file is not evidence of a provider edit.
function positionedChanges(diff: string) {
  const changes: Array<[number, string]> = [];
  let oldLine = 0, newLine = 0, inHunk = false;
  for (const line of diff.split("\n")) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
      inHunk = true;
    } else if (inHunk) {
      if (line.startsWith("-")) changes.push([oldLine++, line]);
      else if (line.startsWith("+")) changes.push([newLine++, line]);
      else if (line.startsWith(" ")) { oldLine++; newLine++; }
      else if (line !== "") return [];
    }
  }
  return changes;
}

function matchesEdits(patch: string, calls: readonly ThreadToolCall[]) {
  // Provider text patches do not establish ownership of mode or type changes.
  if (/^(?:old mode|new mode|(?:new|deleted) file mode (?!100644))/m.test(patch)) return false;
  const detail = calls[0]?.detail;
  if (calls.length !== 1 || !detail?.diff || detail.files?.length !== 1) return false;
  const kind = detail.files[0]?.kind;
  const changes = positionedChanges(patch);
  if (!changes.length) return false;
  if (kind === "modify") return isDeepStrictEqual(changes, positionedChanges(detail.diff));
  if (kind !== "add" && kind !== "delete") return false;
  if (!patch.includes(kind === "add" ? "\nnew file mode " : "\ndeleted file mode ")) return false;
  return changes.map(([, line]) => line.slice(1) + "\n").join("") === detail.diff;
}
