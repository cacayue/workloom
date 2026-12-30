import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type { ExecutionScope, GitRefVerificationTarget } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { baseGitEnv } from "./git-env.ts";

const exec = promisify(execFile);
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const unavailable = () => new RuntimeError("Runtime:WorktreeUnavailable", undefined, { reasonCode: "git_ref_local_target_required" });
const env = { ...baseGitEnv(process.env), GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" };

async function git(args: string[]) {
  const { stdout, stderr } = await exec("git", args, { env, timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true });
  if (stderr) throw unavailable();
  return stdout;
}

export async function prepareGitRefVerification(
  scope: ExecutionScope, root: string, repositoryIdentity: string, branch: string, expectedCommit: string,
) {
  const ref = "refs/heads/" + branch;
  if (!oid.test(expectedCommit)) throw unavailable();
  try {
    await git(["-C", root, "check-ref-format", ref]);
    // Use Git's effective configured push destination, not a URL supplied by the caller.
    const configured = (await git(["-C", root, "remote", "get-url", "--push", "--all", "origin"])).replace(/\n$/, "");
    if (!configured || /[\r\n\0]/.test(configured) || (!isAbsolute(configured) && (configured.includes(":") || configured.startsWith("~")))) throw unavailable();
    const directory = resolve(root, configured);
    const fromRoot = relative(root, directory);
    if (!fromRoot || fromRoot === ".." || fromRoot.startsWith(".." + sep) || isAbsolute(fromRoot) || await realpath(directory) !== directory) throw unavailable();
    const info = await stat(directory, { bigint: true });
    if (!info.isDirectory() || (await git(["--git-dir=" + directory, "rev-parse", "--is-bare-repository"])).trim() !== "true") throw unavailable();
    // Persist an opaque synchronization identity, never a checkout or remote path.
    const targetKey = createHash("sha256").update(JSON.stringify([scope, repositoryIdentity, root, directory,
      info.dev.toString(), info.ino.toString(), ref, expectedCommit])).digest("hex");
    const target: GitRefVerificationTarget = { targetKey, remote: "origin", ref, expectedCommit };
    return { target, directory };
  } catch {
    throw unavailable();
  }
}

export async function compareGitRef({ target, directory }: Awaited<ReturnType<typeof prepareGitRefVerification>>) {
  try {
    const output = await git(["--git-dir=" + directory, "for-each-ref", "--count=2",
      "--format=%(refname)%09%(objectname)", "--", target.ref]);
    const row = output.split("\n").map(line => line.split("\t")).find(([ref]) => ref === target.ref);
    const actual = row ? row[1] : null;
    if (actual !== null && (actual === undefined || !oid.test(actual))) throw unavailable();
    const gitComparison = { expected: target.expectedCommit.slice(0, 12), actual: actual?.slice(0, 12) ?? null };
    return actual === target.expectedCommit
      ? { verdict: "satisfied", reason: "predicate_matched", gitComparison } as const
      : { verdict: "blocked", reason: "predicate_mismatch", gitComparison } as const;
  } catch {
    return { verdict: "unverified", reason: "query_unavailable" } as const;
  }
}
