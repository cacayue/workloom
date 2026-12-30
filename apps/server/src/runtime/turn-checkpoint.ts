import { execFile } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { baseGitEnv } from "./git-env.ts";
import { checkpointPrefix, summarizeRange } from "./git-diff-summary.ts";

const exec = promisify(execFile);

export async function captureCheckpoint(root: string, threadId: string, runId: string, phase: "before" | "after", shared?: () => boolean) {
  const prefix = checkpointPrefix(threadId, runId);
  if (!prefix) return false;
  const signal = AbortSignal.timeout(5000);
  let temp: string | undefined;
  try {
    const env: NodeJS.ProcessEnv = { ...baseGitEnv(process.env), GIT_LITERAL_PATHSPECS: "1", GIT_AUTHOR_NAME: "Workloom", GIT_AUTHOR_EMAIL: "checkpoint@localhost",
      GIT_COMMITTER_NAME: "Workloom", GIT_COMMITTER_EMAIL: "checkpoint@localhost" };
    const git = async (...args: string[]) => (await exec("git", ["-C", root, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args],
      { env, signal, maxBuffer: 4 * 1024 * 1024 })).stdout.trimEnd();
    if (await git("rev-parse", "--show-prefix") !== "") return false;
    const head = await git("rev-parse", "--verify", "HEAD").catch(() => "");
    let commit = head;
    if (!head || await git("status", "--porcelain=v1", "-z", "-unormal")) {
      temp = await mkdtemp(join(tmpdir(), "workloom-checkpoint-"));
      const index = await git("rev-parse", "--path-format=absolute", "--git-path", "index");
      env.GIT_INDEX_FILE = join(temp, "index");
      await copyFile(index, env.GIT_INDEX_FILE).catch(e => { if (e.code !== "ENOENT") throw e; });
      await git("add", "-A", "--", ".");
      const tree = await git("write-tree");
      commit = await git("commit-tree", tree, ...(head ? ["-p", head] : []), "-m", "Workloom turn checkpoint");
    }
    // Never publish an attributable range if a peer could have written during capture.
    if (shared?.()) return false;
    await git("update-ref", prefix + "/" + phase, commit, "");
    if (phase === "after") {
      // update-ref just created the immutable after ref. Only before needs resolving.
      const before = await git("rev-parse", "--verify", prefix + "/before^{commit}").catch(() => "");
      if (before) {
        const result = await summarizeRange(root, { scope: "turn", runId }, [before, commit], signal);
        temp ??= await mkdtemp(join(tmpdir(), "workloom-checkpoint-"));
        const file = join(temp, "summary.json");
        await writeFile(file, JSON.stringify(result.summary));
        const blob = await git("hash-object", "-w", "--", file);
        await git("update-ref", prefix + "/summary", blob);
      }
    }
    return true;
  } catch { return false; }
  finally { if (temp) await rm(temp, { recursive: true, force: true }).catch(() => undefined); }
}
