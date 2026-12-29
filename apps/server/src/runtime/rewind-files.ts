import type { ThreadToolCall } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { execFile } from "node:child_process";
import { lstat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { resolve } from "node:path";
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
  for (const file of files) {
    const matching = calls.filter(call => call.detail?.files?.some(entry => resolve(root, entry.path) === resolve(root, file)));
    if (!matching.length) return;
    const patch = await git(root, [...diff, "--unified=0", before, after, "--", file]);
    if (!matchesEdits(patch, matching)) return;
  }
  const unchanged = async () => {
    // Compare against the captured tree, not the user's index: newly created files
    // may still be untracked. Never stage anything in the real checkout.
    const temp = await mkdtemp(resolve(tmpdir(), "workloom-rewind-"));
    try {
      const env = { ...baseGitEnv(process.env), GIT_INDEX_FILE: resolve(temp, "index"), GIT_LITERAL_PATHSPECS: "1" };
      const run = (args: string[]) => promisify(execFile)("git",
        ["-C", root, "-c", "core.fileMode=true", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args],
        { env, timeout: 10000 });
      await run(["read-tree", after]);
      if ((await run([...diff, "--name-only", after, "--", ...files])).stdout) return false;
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
    // A deleted file may have been recreated outside the index.
    const absent = (await git(root, [...diff, "--name-only", "--diff-filter=D", "-z", before, after])).split("\0").filter(Boolean);
    for (const path of absent) {
      if (await lstat(resolve(root, path)).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      })) return false;
    }
    return true;
  };
  const patch = await git(root, [...diff, "--binary", "--full-index", after, before]);
  const apply = (check: boolean) => new Promise<boolean>(done => {
    const child = execFile("git", ["-C", root, "apply", "--binary", "--whitespace=nowarn", ...(check ? ["--check"] : []), "-"],
      { env: baseGitEnv(process.env), timeout: 10000 }, error => done(!error));
    child.stdin?.on("error", () => done(false)).end(patch);
  });
  return { files, conflict: !await unchanged() || !await apply(true),
    restore: async () => await unchanged() && await apply(false) };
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
