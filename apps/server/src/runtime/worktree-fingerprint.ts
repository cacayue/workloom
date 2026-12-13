import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, readlink } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { baseGitEnv } from "./git-env.ts";

export type ReadonlyVerification = "clean" | "violation" | "unverifiable";

const exec = promisify(execFile);
const MAX_BUFFER = 16 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

export type WorktreeFingerprintResult =
  | { readonly kind: "captured"; readonly fingerprint: string; readonly head: string }
  | { readonly kind: "unverifiable"; readonly reason: string };

/**
 * Compute a deterministic three-part SHA-256 worktree fingerprint:
 *   HEAD + (staged + unstaged diff) + sorted untracked file contents.
 * Returns `unverifiable` when the directory is not a Git worktree or cannot be read.
 */
export async function captureWorktreeFingerprint(
  root: string,
  options?: { readonly timeoutMs?: number },
): Promise<WorktreeFingerprintResult> {
  const signal = AbortSignal.timeout(options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const env: NodeJS.ProcessEnv = { ...baseGitEnv(process.env), GIT_LITERAL_PATHSPECS: "1" };

  const git = async (...args: string[]): Promise<Buffer> => {
    const { stdout } = await exec(
      "git",
      ["-C", root, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args],
      { env, signal, maxBuffer: MAX_BUFFER, encoding: "buffer" },
    );
    return stdout;
  };

  try {
    const inside = (await git("rev-parse", "--is-inside-work-tree")).toString("utf8").trim();
    if (inside !== "true") {
      return { kind: "unverifiable", reason: "not_a_git_worktree" };
    }

    let head = "UNBORN";
    try {
      head = (await git("rev-parse", "--verify", "HEAD")).toString("utf8").trim() || "UNBORN";
    } catch {
      head = "UNBORN";
    }

    const stagedDiff = await git("diff", "--cached", "--binary", "--no-ext-diff");
    const unstagedDiff = await git("diff", "--binary", "--no-ext-diff");
    const untrackedRaw = await git("ls-files", "--others", "--exclude-standard", "-z");
    const untrackedPaths = untrackedRaw
      .toString("utf8")
      .split("\0")
      .filter(Boolean)
      .sort();

    const hash = createHash("sha256");
    hash.update("worktree-fingerprint-v1\0");
    hash.update(`head:${head}\0`);
    hash.update(`staged:${stagedDiff.length}\0`);
    hash.update(stagedDiff);
    hash.update(`\0unstaged:${unstagedDiff.length}\0`);
    hash.update(unstagedDiff);
    hash.update(`\0untracked:${untrackedPaths.length}\0`);

    for (const relPath of untrackedPaths) {
      const absPath = join(root, relPath);
      const info = await lstat(absPath);
      hash.update(`path:${relPath}\0mode:${info.mode}\0`);
      if (info.isSymbolicLink()) {
        const target = await readlink(absPath);
        hash.update(`symlink:${target}\0`);
      } else if (info.isFile()) {
        const content = await readFile(absPath);
        hash.update(`file:${content.length}\0`);
        hash.update(content);
        hash.update("\0");
      } else {
        hash.update("other\0");
      }
    }

    return { kind: "captured", fingerprint: hash.digest("hex"), head };
  } catch (error) {
    return {
      kind: "unverifiable",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export function verifyReadonlyFingerprint(
  before: string | null | undefined,
  after: string | null | undefined,
): ReadonlyVerification {
  if (!before || !after) return "unverifiable";
  return before === after ? "clean" : "violation";
}
