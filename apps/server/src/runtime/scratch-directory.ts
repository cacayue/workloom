import { lstat, mkdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import type { RuntimeMode } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { verifyNonGitDirectory } from "./workspace.ts";

export async function resolveScratchDirectory(stateDir: string, mode: RuntimeMode, expected?: string) {
  try {
    const state = await realpath(stateDir);
    const scratch = join(state, "scratch");
    if (expected !== undefined && expected !== scratch) throw new RuntimeError("Runtime:WorktreeUnavailable");
    if (expected === undefined) {
      await verifyNonGitDirectory(state, mode);
      await mkdir(scratch, { mode: 0o700 }).catch((error: unknown) => {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      });
    }
    if (!(await lstat(scratch)).isDirectory()) throw new RuntimeError("Runtime:WorktreeUnavailable");
    return await verifyNonGitDirectory(scratch, mode);
  } catch {
    throw new RuntimeError("Runtime:WorktreeUnavailable");
  }
}
