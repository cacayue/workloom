import type { ThreadToolCall } from "@workloom/contracts";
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
        ["-C", root, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args],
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

function matchesEdits(patch: string, calls: readonly ThreadToolCall[]) {
  const changes = patch.slice(patch.indexOf("@@")).split("\n").filter(line => /^[+-]/.test(line));
  if (!changes.length || !patch.includes("@@")) return false;
  const evidence = new Map<string, number>();
  for (const { detail } of calls) {
    if (!detail?.diff || detail.files?.length !== 1) continue;
    const kind = detail.files[0]?.kind;
    const prefix = kind === "add" ? "+" : kind === "delete" ? "-" : "";
    for (const line of detail.diff.split("\n")) {
      const key = prefix + line;
      evidence.set(key, (evidence.get(key) ?? 0) + 1);
    }
  }
  return changes.every(line => {
    const count = evidence.get(line) ?? 0;
    if (!count) return false;
    evidence.set(line, count - 1);
    return true;
  });
}
